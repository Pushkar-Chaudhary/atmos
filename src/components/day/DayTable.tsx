"use client";
import type { Forecast } from "@/lib/types";
import { WINDOW_HOURS } from "@/lib/derive";
import { clock, compass, fmtPct, fmtSpeed, fmtTemp, rain } from "@/lib/format";
import { describe } from "@/lib/weather-codes";
import { useAtmos } from "@/store/atmos";

/** The same 24 hours as text: the accessible twin of the drawing above it. */
export function DayTable({ f, start }: { f: Forecast; start: number }) {
  const units = useAtmos((s) => s.units);
  const h = f.hourly;
  return (
    <details className="table">
      <summary>Read the hours as a table</summary>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Hourly forecast table">
        <table>
          <thead><tr><th scope="col">Time</th><th scope="col">Conditions</th><th scope="col">Temp.</th><th scope="col">Feels</th><th scope="col">Rain or snow</th><th scope="col">Amount</th><th scope="col">Wind</th></tr></thead>
          <tbody>
            {Array.from({ length: WINDOW_HOURS }, (_, k) => start + k).map((i) => (
              <tr key={i}>
                <th scope="row">{clock(h.time[i], f.timezone)}</th><td>{describe(h.code[i]).label}</td><td>{fmtTemp(h.temp[i], units)}</td><td>{fmtTemp(h.feels[i], units)}</td>
                <td>{fmtPct(h.pop[i + 1])}</td><td>{rain(h.precip[i + 1], units)}</td><td>{fmtSpeed(h.wind[i], units)} from {compass(h.windDir[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
