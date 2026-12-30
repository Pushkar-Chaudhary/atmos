"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtmos, useDerived } from "@/store/atmos";
import { fetchAirColumn } from "@/lib/open-meteo";
import { WINDOW_HOURS } from "@/lib/derive";
import { cloudBands, freezingLevel, sampleColumn } from "@/lib/column";
import { altitude, clock, fmtTemp } from "@/lib/format";
import { clamp } from "@/lib/math";
import type { AirColumn } from "@/lib/types";
import { useSeen, useWidth } from "../hooks";

const CEILING = 12_500;
const H = 420;
const Y = (m: number) => H - (m / CEILING) * H;

/** A vertical slice through the atmosphere: altitude up, time across, cloud as line weight. */
export function AirSection() {
  const { forecast: f, units, setCursor } = useAtmos();
  const d = useDerived();
  const [host, near] = useSeen<HTMLElement>("500px");
  const [col, setCol] = useState<{ id: string; data: AirColumn } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const place = f?.place;

  useEffect(() => {
    if (!near || !place) return;
    let stale = false;
    setFailed(null);
    fetchAirColumn(place).then((data) => !stale && setCol({ id: place.id, data }), (e: Error) => !stale && setFailed(e.message));
    return () => { stale = true; };
  }, [near, place]);

  const c = col && col.id === place?.id ? col.data : null;
  const bands = c && d ? cloudBands(c, d.position) : [];
  const zero = c && d ? freezingLevel(c, d.position) : null;
  const surfaceFrozen = d ? d.instant.temp <= 0 : false;
  const at5 = c && d ? sampleColumn(c, c.temp, d.position, 5500) : null;

  return (
    <section ref={host} className="sec air" id="air" aria-labelledby="air-h">
      <header className="air-head">
        <h2 id="air-h">The air above {place?.name ?? "you"}</h2>
        <p className="lede">A slice through the atmosphere, from the ground to cruising altitude. Heavier lines mean thicker cloud.</p>
      </header>
      <div className="tl air-tl">
        <div className="air-axis" aria-hidden="true">
          {[0, 3000, 6000, 9000, 12000].map((m) => <span key={m} style={{ top: Y(m) }}>{m === 0 ? "Sea level" : altitude(m, units)}</span>)}
        </div>
        <div className="tl-plot air-plot">
          {c && d && f ? <Slice c={c} start={d.start} hours={d.hours} onSet={setCursor} label={`Cloud cover by altitude for 24 hours from ${clock(d.instant.time, f.timezone)}`} />
            : <div className="air-wait" role="status">{failed ?? "Reading the vertical profile"}</div>}
        </div>
      </div>
      <dl className="air-facts">
        <div><dt>Lowest cloud base</dt><dd>{!c ? "–" : bands.length ? (bands[0].base - c.elevation < 150 ? "At the ground" : altitude(bands[0].base, units)) : "No cloud layer"}</dd></div>
        <div><dt>Highest cloud top</dt><dd>{!c ? "–" : bands.length ? (bands.at(-1)!.top > 11_800 ? `Above ${altitude(11_800, units)}` : altitude(bands.at(-1)!.top, units)) : "No cloud layer"}</dd></div>
        <div><dt>Freezing level</dt><dd>{!c ? "–" : zero != null ? altitude(zero, units) : surfaceFrozen ? "At the ground" : "–"}</dd></div>
        <div><dt>Air at {altitude(5500, units)}</dt><dd>{at5 != null ? fmtTemp(at5, units) : "–"}</dd></div>
      </dl>
    </section>
  );
}

function Slice({ c, start, hours, onSet, label }: { c: AirColumn; start: number; hours: number; onSet: (h: number) => void; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !w) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    el.width = w * dpr;
    el.height = H * dpr;
    const g = el.getContext("2d")!;
    g.scale(dpr, dpr);
    g.fillStyle = getComputedStyle(el).color;
    const row = 7, dash = 5;
    for (let y = row / 2; y < H; y += row) {
      const m = ((H - y) / H) * CEILING;
      if (m < c.elevation) continue;
      for (let x = 0; x < w; x += dash) {
        const cover = sampleColumn(c, c.cloud, start + ((x + dash / 2) / w) * WINDOW_HOURS, m) ?? 0;
        const weight = clamp((cover - 4) / 96) ** 1.15 * (row - 1.6);
        if (weight > 0.22) g.fillRect(x, y - weight / 2, dash + 0.4, weight);
      }
    }
  }, [c, start, w]);

  const zero = useMemo(() => {
    let d = "", pen = false;
    for (let i = 0; i <= WINDOW_HOURS * 2; i++) {
      const z = freezingLevel(c, start + i / 2);
      if (z == null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${((i / 2 / WINDOW_HOURS) * w).toFixed(1)},${Y(z).toFixed(1)}`;
      pen = true;
    }
    return d;
  }, [c, start, w]);
  const zeroHere = freezingLevel(c, start + hours);
  const x = (hours / WINDOW_HOURS) * w;

  const set = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    onSet(Math.round(clamp((clientX - r.left) / r.width) * WINDOW_HOURS * 12) / 12);
  };
  return (
    <div ref={ref} className="slice" style={{ height: H }}
      onPointerDown={(e) => { if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e.clientX); }}>
      <canvas key={`${start}-${c.elevation}`} ref={canvas} style={{ width: "100%", height: H }} role="img" aria-label={label} />
      <svg width={w} height={H} aria-hidden="true">
        {c.elevation > 60 && <rect x={0} width={w} y={Y(c.elevation)} height={H - Y(c.elevation)} className="terrain" />}
        <line x1={0} x2={w} y1={Y(8849)} y2={Y(8849)} className="ref" /><text x={w} y={Y(8849) - 7} textAnchor="end" className="ref-t">Everest</text>
        <line x1={0} x2={w} y1={Y(11000)} y2={Y(11000)} className="ref" /><text x={w} y={Y(11000) - 7} textAnchor="end" className="ref-t">Airliners</text>
        <path d={zero} className="zero-halo" /><path d={zero} className="zero-line" />
        {zeroHere != null && (
          <g transform={`translate(${x},${Y(zeroHere)})`}>
            <circle r="4" className="zero-dot" />
            <text x={x > w - 90 ? -12 : 12} y="-9" textAnchor={x > w - 90 ? "end" : "start"} className="zero-t">0° freezing</text>
          </g>
        )}
      </svg>
      <div className="tl-needle" style={{ transform: `translateX(${x}px)` }} />
    </div>
  );
}
