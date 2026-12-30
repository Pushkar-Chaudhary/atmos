"use client";
import { useAtmos } from "@/store/atmos";
import { dayMonth, fmtPct, fmtTemp, rain, weekday, weekdayShort } from "@/lib/format";
import { describe } from "@/lib/weather-codes";
import { monotonePath, type Pt } from "@/lib/math";
import type { Forecast, Units } from "@/lib/types";
import { useSeries } from "../hooks";

function summary(f: Forecast, u: Units) {
  const hi = f.days.reduce((a, b) => (b.max > a.max ? b : a));
  const lo = f.days.reduce((a, b) => (b.min < a.min ? b : a));
  const wet = f.days.filter((d) => d.precip >= 1);
  const name = (t: number) => (t === f.days[0].time ? "today" : weekday(t, f.timezone));
  const water = wet.length === 0 ? "No day brings meaningful rain." : wet.length === 1 ? `Only ${name(wet[0].time)} looks wet.` : wet.length === f.days.length ? "Every day looks wet." : `${wet.length} of ${f.days.length} days look wet.`;
  return `Warmest ${name(hi.time)} at ${fmtTemp(hi.max, u)}, coldest ${name(lo.time)} at ${fmtTemp(lo.min, u)}. ${water}`;
}

export function WeekSection() {
  const { forecast: f, day, setDay, units } = useAtmos();
  return (
    <section className="sec week" id="week" aria-labelledby="week-h">
      <div className="week-intro">
        <h2 id="week-h">Seven days</h2>
        <p className="lede">{f ? summary(f, units) : " "}</p>
      </div>
      {f ? <Days f={f} day={day} setDay={setDay} units={units} /> : <div className="hold" style={{ height: 460 }} />}
    </section>
  );
}

function Days({ f, day, setDay, units }: { f: Forecast; day: number; setDay: (d: number) => void; units: Units }) {
  const n = f.days.length;
  const highs = useSeries(f.days.map((d) => d.max));
  const lows = useSeries(f.days.map((d) => d.min));
  const top = Math.max(...highs), bottom = Math.min(...lows), span = Math.max(4, top - bottom);
  const pos = (t: number) => (top - t) / span; // 0 warmest, 1 coldest
  const pick = (i: number) => { setDay(i); document.getElementById("hours")?.scrollIntoView(); };

  const edge = (v: number[]): Pt[] => [[0, pos(v[0]) * 100], ...v.map((t, i): Pt => [((i + 0.5) / n) * 700, pos(t) * 100]), [700, pos(v[n - 1]) * 100]];
  return (
    <div className="days" style={{ "--n": n } as React.CSSProperties}>
      <svg className="ribbon" viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={monotonePath(edge(highs))} /><path d={monotonePath(edge(lows))} />
      </svg>
      {f.days.map((d, i) => {
        const c = describe(d.code);
        return (
          <button key={d.time} className="day" aria-pressed={i === day} onClick={() => pick(i)}
            aria-label={`${weekday(d.time, f.timezone)} ${dayMonth(d.time, f.timezone)}: ${c.label}, high ${fmtTemp(d.max, units)}, low ${fmtTemp(d.min, units)}, ${fmtPct(d.pop)} chance of precipitation. Show hours.`}>
            <span className="day-name">{i === 0 ? "Today" : weekdayShort(d.time, f.timezone)}<em>{dayMonth(d.time, f.timezone).replace(/ (\w{3})\w*$/, " $1")}</em></span>
            <span className="day-scale" style={{ "--a": pos(highs[i]), "--b": pos(lows[i]) } as React.CSSProperties}>
              <span className="range" data-hot={d.max >= 30}><b>{fmtTemp(d.max, units)}</b><i /><u>{fmtTemp(d.min, units)}</u></span>
            </span>
            <span className="day-sky">{c.label}</span>
            <span className="day-rain"><span className="day-pop"><i style={{ width: `${Number.isFinite(d.pop) ? d.pop : 0}%` }} /></span>{fmtPct(d.pop)}<em>{d.precip >= 0.1 ? rain(d.precip, units) : "dry"}</em></span>
          </button>
        );
      })}
    </div>
  );
}
