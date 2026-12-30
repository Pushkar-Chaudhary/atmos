"use client";
import { useAtmos, useDerived } from "@/store/atmos";
import { WINDOW_HOURS, comfort, pressureTendency, slice, uvLabel } from "@/lib/derive";
import { clock, compass, distance, fmtPct, fmtSpeed, fmtTemp, pressure, pressureUnit, signed, speed, speedUnit } from "@/lib/format";
import { clamp, monotonePath, type Pt } from "@/lib/math";
import type { Forecast, Instant, Units } from "@/lib/types";
import type { Derived } from "@/store/atmos";
import { useSeries, useWidth } from "../hooks";

export function ReadingsSection() {
  const { forecast: f, units } = useAtmos();
  const d = useDerived();
  if (!f || !d) return <section className="sec readings"><div className="hold" style={{ height: 620 }} /></section>;
  const p = { f, d, now: d.instant, units };
  return (
    <section className="sec readings" aria-label="Readings">
      <Wind {...p} />
      <div className="readings-rest">
        <Moisture {...p} />
        <Pressure {...p} />
        <Uv {...p} />
        <Visibility {...p} />
      </div>
    </section>
  );
}
interface P { f: Forecast; d: Derived; now: Instant; units: Units }

/** Every spoke is one forecast hour: it points where the wind comes from, and its length is the speed. */
function Wind({ f, d, now, units }: P) {
  const w = useSeries(slice(f, "wind", d.start));
  const dir = slice(f, "windDir", d.start);
  const max = Math.max(20, ...w);
  const ring = [10, 20, 40, 80].filter((r) => r <= max * 1.05).slice(-2);
  const R = 168, R0 = 26;
  const r = (v: number) => R0 + (v / max) * (R - R0);
  const tip = (deg: number, len: number) => { const a = ((deg - 90) * Math.PI) / 180; return [Math.cos(a) * len, Math.sin(a) * len]; };
  return (
    <div className="wind">
      <h3>Wind</h3>
      <p className="big">{Number.isFinite(now.wind) ? Math.round(speed(now.wind, units)) : "–"}<small>{speedUnit(units)}</small></p>
      <p className="sub">From the {compass(now.windDir)}, gusts {fmtSpeed(now.gust, units)}</p>
      <svg viewBox="-200 -200 400 400" role="img" aria-label={`Wind over 24 hours, now ${fmtSpeed(now.wind, units)} from the ${compass(now.windDir)}`}>
        {Array.from({ length: 72 }, (_, i) => {
          const [x1, y1] = tip(i * 5, 184), [x2, y2] = tip(i * 5, i % 18 === 0 ? 172 : i % 9 === 0 ? 176 : 180);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="dial" />;
        })}
        {ring.map((v) => <g key={v}><circle r={r(v)} className="ring" /><text x="4" y={r(v) - 4} className="ax">{Math.round(speed(v, units))}</text></g>)}
        {[["N", 0], ["E", 90], ["S", 180], ["W", 270]].map(([l, a]) => { const [x, y] = tip(a as number, 194); return <text key={l} x={x} y={y + 4} textAnchor="middle" className="ax strong">{l}</text>; })}
        {w.slice(0, WINDOW_HOURS).map((v, i) => {
          const [x1, y1] = tip(dir[i], R0), [x2, y2] = tip(dir[i], r(v));
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="spoke" />;
        })}
        <g className="vane" style={{ transform: `rotate(${now.windDir}deg)` }}>
          <line y1={-R0} y2={-r(now.wind || 0)} /><circle cy={-r(now.wind || 0)} r="4.5" />
        </g>
      </svg>
      <p className="hint">Each spoke is one hour, pointing to where the wind comes from.</p>
    </div>
  );
}

/** Temperature and dew point on one scale. The closer they sit, the closer the air is to fog. */
function Moisture({ f, d, now, units }: P) {
  const t = slice(f, "temp", d.start), w = slice(f, "dewPoint", d.start);
  const lo = Math.floor(Math.min(...w, ...t) - 1), hi = Math.ceil(Math.max(...t, ...w) + 1);
  const x = (v: number) => clamp((v - lo) / (hi - lo)) * 100;
  const gap = now.temp - now.dewPoint;
  return (
    <div className="reading wide">
      <h3>Humidity</h3>
      <p className="big">{fmtPct(now.humidity)}</p>
      <div className="dew" role="img" aria-label={`Dew point ${fmtTemp(now.dewPoint, units)}, air ${fmtTemp(now.temp, units)}`}>
        <div className="dew-axis" />
        <div className="dew-gap" style={{ left: `${x(now.dewPoint)}%`, right: `${100 - x(now.temp)}%` }} />
        <span className="dew-a" style={{ left: `${x(now.dewPoint)}%` }}><b>{fmtTemp(now.dewPoint, units)}</b>Dew point</span>
        <span className="dew-b" style={{ left: `${x(now.temp)}%` }}><b>{fmtTemp(now.temp, units)}</b>Air</span>
      </div>
      <p className="sub">{gap < 1.5 ? "The air is almost saturated, so mist or fog can form." : `${comfort(now.dewPoint)}. It would have to cool ${signed(gap * (units === "imperial" ? 1.8 : 1))}° for ${now.dewPoint < 0 ? "frost" : "dew"} to form.`}</p>
    </div>
  );
}

function Pressure({ f, d, now, units }: P) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const v = useSeries(slice(f, "pressure", d.start));
  const mid = (Math.max(...v) + Math.min(...v)) / 2, half = Math.max(5, (Math.max(...v) - Math.min(...v)) / 2);
  const y = (p: number) => 44 - ((p - mid) / half) * 34;
  const pts: Pt[] = v.map((p, i) => [(i / WINDOW_HOURS) * w, y(p)]);
  const tend = pressureTendency(f, d.position);
  const x = (d.hours / WINDOW_HOURS) * w;
  const here = v[Math.floor(d.hours)] + ((v[Math.min(24, Math.floor(d.hours) + 1)] ?? 0) - v[Math.floor(d.hours)]) * (d.hours % 1);
  return (
    <div className="reading">
      <h3>Pressure</h3>
      <p className="big">{pressure(now.pressure, units)}<small>{pressureUnit(units)}</small></p>
      <div ref={ref} className="spark">
        <svg width={w} height="88" role="img" aria-label={`Pressure over 24 hours, ${tend.label.toLowerCase()}`}>
          <line x1="0" x2={w} y1="87.5" y2="87.5" className="rule" /><path d={w ? monotonePath(pts) : ""} className="curve thin" />
          <line x1={x} x2={x} y1="0" y2="88" className="needle-line" /><circle cx={x} cy={y(here)} r="3.5" className="dot" />
        </svg>
      </div>
      <p className="sub">{tend.label}, {tend.delta >= 0 ? "+" : ""}{signed(tend.delta, 1)} hPa in three hours</p>
    </div>
  );
}

function Uv({ f, d, now }: P) {
  const v = useSeries(slice(f, "uv", d.start));
  const peak = v.indexOf(Math.max(...v));
  return (
    <div className="reading">
      <h3>UV index</h3>
      <p className="big">{Number.isFinite(now.uv) ? Math.round(now.uv) : "–"}<small>{uvLabel(now.uv || 0)}</small></p>
      <div className="uv" role="img" aria-label={`UV index peaks at ${Math.round(v[peak] || 0)}`}>
        {v.slice(0, WINDOW_HOURS).map((u, i) => <i key={i} data-at={i === Math.floor(d.hours)} data-high={u >= 6} style={{ height: `${Math.max(1.5, clamp(u / 11) * 100)}%` }} />)}
      </div>
      <p className="sub">{v[peak] < 0.5 ? "No meaningful UV in this period" : `Peaks at ${Math.round(v[peak])} around ${clock(f.hourly.time[d.start + peak], f.timezone)}`}</p>
    </div>
  );
}

const POSTS = [0.5, 1, 2, 5, 10, 20, 40];
/** Posts at real distances, faded by Koschmieder's law: contrast = e^(-3.912 d / V). */
function Visibility({ now, units }: P) {
  const V = now.visibility == null ? null : Math.max(0.05, now.visibility / 1000);
  return (
    <div className="reading wide">
      <h3>Visibility</h3>
      <p className="big">{now.visibility == null ? "–" : distance(now.visibility, units)}</p>
      <div className="posts" role="img" aria-label={V ? `Objects fade from view at ${distance(now.visibility!, units)}` : "Visibility is not supplied for this place"}>
        {POSTS.map((k, i) => (
          <span key={k} style={{ left: `${(i / (POSTS.length - 1)) * 91}%` }}>
            <i style={{ height: `${100 - i * 11.5}%`, opacity: V ? Math.max(0.05, Math.exp((-3.912 * k) / V)) : 0.05 }} />
            <em>{distance(k * 1000, units).replace(".0", "")}</em>
          </span>
        ))}
      </div>
      <p className="sub">{V == null ? "The model does not supply visibility here." : V > 20 ? "Very clear. Distant landmarks stand out." : V > 10 ? "Clear" : V > 4 ? "Slight haze in the distance" : V > 1 ? "Hazy. Distant buildings fade." : "Fog. Allow more time on the road."}</p>
    </div>
  );
}
