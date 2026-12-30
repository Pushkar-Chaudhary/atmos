"use client";
import { useRef } from "react";
import { useAtmos, useDerived } from "@/store/atmos";
import { WINDOW_HOURS, slice } from "@/lib/derive";
import { clock, fmtTemp, hour, weekday, weekdayShort } from "@/lib/format";
import { describe } from "@/lib/weather-codes";
import { sunPosition } from "@/lib/astro";
import { clamp } from "@/lib/math";

/** The one control that drives the whole page: a 24-hour rule with a needle. */
export function Ruler() {
  const { forecast: f, day, cursor, setCursor, units } = useAtmos();
  const d = useDerived();
  const track = useRef<HTMLDivElement>(null);
  if (!f || !d) return <div className="ruler" aria-hidden="true" />;

  const tz = f.timezone;
  const times = f.hourly.time.slice(d.start, d.start + WINDOW_HOURS + 1);
  const wet = slice(f, "precip", d.start);
  const live = d.instant.live;
  const set = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    setCursor(Math.round(clamp((x - r.left) / r.width) * WINDOW_HOURS * 12) / 12); // five-minute detents
  };
  const label = `${live ? "Now" : weekday(d.instant.time, tz)}, ${clock(d.instant.time, tz)}, ${fmtTemp(d.instant.temp, units)}, ${describe(d.instant.code).label}`;

  return (
    <div className="ruler" role="group" aria-label="Time">
      <div className="ruler-read">
        <span>{live ? "Now" : weekdayShort(d.instant.time, tz)}</span>
        <strong>{clock(d.instant.time, tz)}</strong>
      </div>
      <div
        ref={track} className="ruler-track" role="slider" tabIndex={0} aria-label="Time of forecast"
        aria-valuemin={0} aria-valuemax={WINDOW_HOURS} aria-valuenow={Number(d.hours.toFixed(2))} aria-valuetext={label}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e.clientX); }}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 6, PageDown: -6 }[e.key];
          if (step) { e.preventDefault(); setCursor(clamp(Math.round(d.hours) + step, 0, 24)); }
          if (e.key === "Home") { e.preventDefault(); setCursor(day === 0 ? null : 0); }
          if (e.key === "End") { e.preventDefault(); setCursor(24); }
        }}
      >
        {times.map((t, i) => {
          const h = hour(t, tz);
          const up = i < WINDOW_HOURS && sunPosition(t + 1800, f.place.lat, f.place.lon).altitude > -0.8;
          return (
            <span key={t} className="tick" data-major={h % 3 === 0} data-six={h % 6 === 0} style={{ left: `${(i / WINDOW_HOURS) * 100}%` }}>
              {h % 3 === 0 && <b>{String(h).padStart(2, "0")}</b>}
              {up && <i className="sunlit" />}
              {i < WINDOW_HOURS && wet[i + 1] >= 0.1 && <i className="wet" />}
            </span>
          );
        })}
        <span className="needle" data-live={live} style={{ left: `${(d.hours / WINDOW_HOURS) * 100}%` }} />
      </div>
      <button className="ruler-now" onClick={() => useAtmos.setState({ day: 0, cursor: null })} disabled={live}>{live ? "Live" : "Now"}</button>
    </div>
  );
}
