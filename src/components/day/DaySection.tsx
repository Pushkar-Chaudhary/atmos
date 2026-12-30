"use client";
import { useAtmos, useDerived } from "@/store/atmos";
import { dayMonth, weekday, weekdayShort } from "@/lib/format";
import { DayTimeline } from "./DayTimeline";
import { DayTable } from "./DayTable";

export function DaySection() {
  const { forecast: f, day, setDay } = useAtmos();
  const d = useDerived();
  return (
    <section className="sec" id="hours" aria-labelledby="hours-h">
      <header className="sec-head">
        <h2 id="hours-h">{!f || day === 0 ? "The next 24 hours" : `${weekday(f.days[day].time, f.timezone)}, ${dayMonth(f.days[day].time, f.timezone)}`}</h2>
        <div className="periods" role="group" aria-label="Forecast period">
          {f?.days.map((x, i) => (
            <button key={x.time} aria-pressed={i === day} onClick={() => setDay(i)}>{i === 0 ? "Next 24 h" : weekdayShort(x.time, f.timezone)}</button>
          ))}
        </div>
      </header>
      {f && d ? <><DayTimeline f={f} start={d.start} /><DayTable f={f} start={d.start} /></> : <div className="hold" style={{ height: 520 }} />}
    </section>
  );
}
