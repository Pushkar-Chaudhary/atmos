"use client";
import { useAtmos } from "@/store/atmos";
import { ADVICE, deriveAdvisories, hazardOf } from "@/lib/derive";
import { clock, weekdayShort } from "@/lib/format";
import type { Severity, Warning } from "@/lib/types";

const LEVEL: Record<Severity, number> = { minor: 1, moderate: 2, severe: 3, extreme: 4 };

/** Severity as count and word, never as colour alone. */
function Level({ s }: { s: Severity }) {
  return (
    <span className="level" data-s={s}>
      <svg width="26" height="14" aria-hidden="true">{[0, 1, 2, 3].map((i) => <rect key={i} x={i * 7} y={10 - i * 3} width="4" height={4 + i * 3} data-on={i < LEVEL[s]} />)}</svg>
      {s[0].toUpperCase() + s.slice(1)}
    </span>
  );
}

const span = (from: number | undefined, to: number | undefined, tz: string) => {
  const p = (t: number) => `${weekdayShort(t, tz)} ${clock(t, tz)}`;
  return from && to ? `${p(from)} to ${p(to)}` : to ? `Until ${p(to)}` : from ? `From ${p(from)}` : "";
};

function Entry({ w, tz }: { w: Warning; tz: string }) {
  return (
    <li className="warn">
      <Level s={w.severity} />
      <details>
        <summary><strong>{w.event}</strong><span>{span(w.onset, w.expires, tz)}</span></summary>
        {w.description && <p className="pre">{w.description}</p>}
        <h4>Affected areas</h4><p>{w.areas || "Not stated"}</p>
        <h4>{w.instruction ? "Official instructions" : "General safety advice"}</h4>
        {w.instruction ? <p className="pre">{w.instruction}</p> : <ul>{ADVICE[hazardOf(`${w.event} ${w.headline ?? ""}`)].map((a) => <li key={a}>{a}</li>)}</ul>}
        <p className="by">Issued by {w.sender}{w.url && <>. <a href={w.url} rel="noreferrer" target="_blank">Read the original</a></>}</p>
      </details>
    </li>
  );
}

export function WarningsSection() {
  const { forecast: f, warnings: w, warningsFailed, place } = useAtmos();
  const tz = f?.timezone ?? "UTC";
  const local = w?.warnings.filter((x) => x.local) ?? [];
  const away = w?.warnings.filter((x) => !x.local) ?? [];
  const derived = f ? deriveAdvisories(f) : [];
  const name = f?.place.name ?? "this place";

  return (
    <section className="sec warnings" id="warnings" aria-labelledby="warn-h">
      <div className="warn-head">
        <h2 id="warn-h">Warnings</h2>
        <p className="lede">
          {w?.source ? <>Official warnings from <a href={w.source.url}>{w.source.name}</a>, checked at {clock(w.checkedAt, tz)}.</> : w ? null : warningsFailed ? null : "Checking official sources."}
        </p>
      </div>
      <div className="warn-body">
        <h3>Official, {name}</h3>
        {warningsFailed ? <p className="none">The official warning service did not respond. Check your national weather service directly.</p>
          : !w ? <p className="none">Checking…</p>
          : w.coverage === "none" ? <p className="none">ATMOS has no official warning feed for {place?.country ?? "this area"} yet. Check the national weather service there.</p>
          : local.length === 0 ? <p className="none">No official warnings name {name} right now.</p>
          : <ul className="warn-list">{local.map((x) => <Entry key={x.id} w={x} tz={tz} />)}</ul>}

        {away.length > 0 && (
          <details className="away">
            <summary>{away.length} more elsewhere in {place?.country ?? "the country"}</summary>
            <ul className="warn-list">{away.slice(0, 12).map((x) => <Entry key={x.id} w={x} tz={tz} />)}</ul>
            {away.length > 12 && <p className="by">Showing the 12 most severe. {w?.source && <a href={w.source.url}>See all at {w.source.name}</a>}</p>}
          </details>
        )}

        <h3>From the forecast, next 48 hours</h3>
        <p className="by">Calculated by ATMOS from forecast values. These are not official warnings.</p>
        {derived.length === 0 ? <p className="none">Nothing in the forecast passes a safety threshold.</p> : (
          <ul className="warn-list">
            {derived.map((a) => (
              <li className="warn" key={a.id}>
                <Level s={a.severity} />
                <details>
                  <summary><strong>{a.title}</strong><span>{a.from === a.to ? `Around ${weekdayShort(a.from, tz)} ${clock(a.from, tz)}` : span(a.from, a.to, tz)}</span></summary>
                  <p>{a.detail}</p><h4>What to do</h4><ul>{ADVICE[a.id].map((x) => <li key={x}>{x}</li>)}</ul>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
