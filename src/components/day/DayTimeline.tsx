"use client";
import { useId, useState, type PointerEvent } from "react";
import { motion } from "motion/react";
import type { Forecast } from "@/lib/types";
import { WINDOW_HOURS, conditionRuns, instantAt, slice } from "@/lib/derive";
import { clamp, monotonePath, type Pt } from "@/lib/math";
import { clock, compass, fmtPct, fmtSpeed, fmtTemp, rain, speed, speedUnit } from "@/lib/format";
import { describe } from "@/lib/weather-codes";
import { sunPosition } from "@/lib/astro";
import { useAtmos, useDerived } from "@/store/atmos";
import { useSeen, useSeries, useWidth } from "../hooks";

const H = 300; // temperature panel
const TOP = 46;
const HEAT_C = 30;

/**
 * One drawing, four aligned panels (temperature, conditions, precipitation, wind) on the same
 * horizontal track as the ruler. Drawn 1:1 in CSS pixels.
 */
export function DayTimeline({ f, start }: { f: Forecast; start: number }) {
  const { units, setCursor } = useAtmos();
  const d = useDerived()!;
  const [ref, w] = useWidth<HTMLDivElement>();
  const [host, seen] = useSeen<HTMLDivElement>("-25% 0px");
  const [hover, setHover] = useState<number | null>(null);
  const id = useId().replace(/[^\w]/g, "");

  const tempNow = slice(f, "temp", start);
  const temps = useSeries(tempNow);
  const pops = useSeries(slice(f, "pop", start).map((v) => (Number.isFinite(v) ? v : 0)));
  const precip = slice(f, "precip", start);
  const codes = slice(f, "code", start);
  const wind = slice(f, "wind", start);
  const dir = slice(f, "windDir", start);
  const time = f.hourly.time.slice(start, start + WINDOW_HOURS + 1);
  const tz = f.timezone;

  // The scale is tweened with the data, so both ends of a period change stay in frame.
  const [lo, hi] = useSeries((() => {
    const a = Math.min(...tempNow), b = Math.max(...tempNow), pad = Math.max(1, (8 - (b - a)) / 2);
    return [a - pad, b + pad];
  })());

  const X = (h: number) => (h / WINDOW_HOURS) * w;
  const Y = (t: number) => TOP + (1 - (t - lo) / (hi - lo)) * (H - TOP - 26);
  const pts: Pt[] = temps.map((t, i) => [X(i), Y(t)]);
  const line = w ? monotonePath(pts) : "";
  const area = `${line}L${w},${H}L0,${H}Z`;

  const step = [1, 2, 5, 10].find((s) => (hi - lo) / s <= 4.5) ?? 10;
  const grid: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) grid.push(t);

  const iMax = tempNow.indexOf(Math.max(...tempNow)), iMin = tempNow.indexOf(Math.min(...tempNow));
  const narrow = w < 620;
  const at = hover ?? d.hours;
  const here = hover == null ? d.instant : instantAt(f, start + hover);
  const flip = X(at) > w - 190;

  const toHour = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width) * WINDOW_HOURS;
  };

  const nights: [number, number][] = [];
  for (let i = 0; i < 96; i++) {
    const dark = sunPosition(time[0] + (i + 0.5) * 900, f.place.lat, f.place.lon).altitude < -0.8;
    if (!dark) continue;
    const last = nights.at(-1);
    if (last && last[1] === i / 4) last[1] = (i + 1) / 4; else nights.push([i / 4, (i + 1) / 4]);
  }
  const total = precip.slice(1).reduce((a, b) => a + (b || 0), 0);

  return (
    <div className="tl" ref={host}>
      <div className="tl-label" style={{ gridRow: 1 }}>
        <span>Temperature</span>
      </div>
      <div
        className="tl-plot" ref={ref} style={{ gridRow: 1 }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setCursor(Math.round(toHour(e) * 12) / 12);
          else if (e.pointerType === "mouse") setHover(Math.round(toHour(e) * 2) / 2);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => { if (e.pointerType === "mouse") e.currentTarget.setPointerCapture(e.pointerId); setHover(null); setCursor(Math.round(toHour(e) * 12) / 12); }}
      >
        {w > 0 && (
          <>
            <svg width={w} height={H} role="img" aria-label={`Temperature from ${fmtTemp(tempNow[iMin], units)} at ${clock(time[iMin], tz)} to ${fmtTemp(tempNow[iMax], units)} at ${clock(time[iMax], tz)}`}>
              <defs>
                <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={0} y2={H}>
                  <stop offset={clamp(Y(HEAT_C) / H)} className="stop-heat" /><stop offset={clamp(Y(HEAT_C) / H)} className="stop-ink" />
                </linearGradient>
                {/* The reveal animates a clip rectangle; clipping the group itself would hide it from the observer. */}
                <clipPath id={`${id}r`}><motion.rect key={f.place.id} x={0} y={-20} height={H + 20} width={w} style={{ originX: 0 }} initial={{ scaleX: 0 }} animate={{ scaleX: seen ? 1 : 0 }} transition={{ duration: 1.5, ease: [0.3, 0.1, 0.2, 1] }} /></clipPath>
                <clipPath id={`${id}a`}><path d={area} /></clipPath>
              </defs>
              {nights.map(([a, b]) => <rect key={a} x={X(a)} width={X(b) - X(a)} y={0} height={H} className="night" />)}
              {grid.map((t) => (
                <g key={t}>
                  <line x1={0} x2={w} y1={Y(t)} y2={Y(t)} className={t === 0 ? "rule zero" : "rule"} />
                  <text x={narrow ? w : -14} y={Y(t) + (narrow ? -5 : 4)} textAnchor="end" className="ax">{fmtTemp(t, units)}</text>
                </g>
              ))}
              <g key={f.place.id} clipPath={`url(#${id}r)`}>
                <g clipPath={`url(#${id}a)`}>
                  {Array.from({ length: WINDOW_HOURS * (narrow ? 2 : 4) + 1 }, (_, i) => {
                    const h = i / (narrow ? 2 : 4);
                    return <line key={i} x1={X(h)} x2={X(h) + 0.001} y1={0} y2={H} className="hatch" stroke={`url(#${id}g)`} data-past={h > at} />;
                  })}
                </g>
                <path d={line} className="curve" stroke={`url(#${id}g)`} />
              </g>
              {[iMax, ...(Math.abs(iMax - iMin) > 2 ? [iMin] : [])].map((i) => {
                const top = i === iMax;
                const anchor = X(i) < 40 ? "start" : X(i) > w - 40 ? "end" : "middle";
                return (
                  <text key={i} x={X(i)} y={Y(temps[i]) + (top ? -14 : 24)} textAnchor={anchor} className="peak" opacity={Math.abs(at - i) < (narrow ? 5 : 2.4) ? 0 : 1}>
                    {fmtTemp(tempNow[i], units)}<tspan dx="6" className="peak-t">{clock(time[i], tz)}</tspan>
                  </text>
                );
              })}
            </svg>
            <div className="tl-needle" style={{ transform: `translateX(${X(d.hours)}px)` }} />
            {hover != null && <div className="tl-needle ghost" style={{ transform: `translateX(${X(hover)}px)` }} />}
            <div className="tl-dot" style={{ transform: `translate(${X(at)}px, ${Y(here.live ? instantAt(f, start + at).temp : here.temp)}px)` }} />
            <div className="tip" data-flip={flip} style={{ transform: `translateX(${X(at)}px)` }}>
              <strong>{fmtTemp(here.temp, units)}</strong>
              <span>{clock(here.time, tz)}, {describe(here.code).label.toLowerCase()}</span>
              <span>{fmtPct(here.pop)} chance of rain or snow{here.precip >= 0.1 ? `, ${rain(here.precip, units)}` : ""}</span>
              <span>{fmtSpeed(here.wind, units)} from {compass(here.windDir)}</span>
            </div>
          </>
        )}
      </div>

      <div className="tl-label" style={{ gridRow: 2 }}><span>Sky</span></div>
      <div className="tl-row runs" style={{ gridRow: 2 }}>
        {conditionRuns(codes.slice(0, WINDOW_HOURS)).map((r) => {
          const c = describe(r.code), room = ((r.to - r.from) / WINDOW_HOURS) * w;
          return (
            <div key={r.from} className="run" data-family={c.family} title={`${c.label}, ${clock(time[r.from], tz)} to ${clock(time[r.to], tz)}`}
              style={{ left: `${(r.from / WINDOW_HOURS) * 100}%`, width: `${((r.to - r.from) / WINDOW_HOURS) * 100}%` }}>
              {room > c.short.length * 7.4 + 14 && <span>{c.short}</span>}
            </div>
          );
        })}
      </div>

      <div className="tl-label" style={{ gridRow: 3 }}>
        <span>Rain or snow</span><em>{total >= 0.1 ? `${rain(total, units)} in total` : "Chance by hour"}</em>
      </div>
      <div className="tl-row rain" style={{ gridRow: 3 }}>
        {pops.slice(1).map((p, i) => (
          <div key={i} className="bar" data-wet={precip[i + 1] >= 0.1} title={`${clock(time[i], tz)}: ${fmtPct(f.hourly.pop[start + i + 1])}, ${rain(precip[i + 1], units)}`}
            style={{ left: `${(i / WINDOW_HOURS) * 100}%`, width: `${100 / WINDOW_HOURS}%` }}>
            <i style={{ height: `${Math.max(p, 0)}%` }} />
          </div>
        ))}
        <span className="cap" style={{ top: 0 }}>100%</span>
        <div className="row-needle" style={{ left: `${(d.hours / WINDOW_HOURS) * 100}%` }} />
      </div>

      <div className="tl-label" style={{ gridRow: 4 }}><span>Wind</span><em>{speedUnit(units)}</em></div>
      <div className="tl-row winds" style={{ gridRow: 4 }}>
        {wind.map((v, i) => {
          const every = narrow ? 4 : 2;
          if (i % every || i === WINDOW_HOURS) return null;
          const len = 9 + clamp(v / 60) * 19;
          return (
            <div key={i} className="gust" data-strong={v >= 50} style={{ left: `${((i + every / 2) / WINDOW_HOURS) * 100}%` }}>
              <svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true">
                <g transform={`rotate(${dir[i] + 180})`}><path d={`M0 ${len / 2}V${-len / 2}M-3.4 ${-len / 2 + 4}L0 ${-len / 2}L3.4 ${-len / 2 + 4}`} /></g>
              </svg>
              <span>{Number.isFinite(v) ? Math.round(speed(v, units)) : "–"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
