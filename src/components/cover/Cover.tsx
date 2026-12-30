"use client";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useAtmos, useDerived } from "@/store/atmos";
import { Sky } from "@/sky/Sky";
import { REACH, facesSouth, frame } from "@/sky/params";
import { deriveAdvisories, narrate } from "@/lib/derive";
import { clock, duration, fmtTemp, signed, temp } from "@/lib/format";
import { describe } from "@/lib/weather-codes";
import { moonPhase, moonPhaseName } from "@/lib/astro";
import { formatCoords } from "@/lib/open-meteo";

const ease = [0.22, 0.8, 0.24, 1] as const;

export function Cover() {
  const { forecast: f, place, day, units, warnings, setSearch } = useAtmos();
  const d = useDerived();
  const ref = useRef<HTMLElement>(null);

  // The canvas and the type share one composition grid.
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => {
      const g = frame(el.clientWidth, el.clientHeight);
      el.style.setProperty("--cx", `${g.cx}px`);
      el.style.setProperty("--unit", `${g.unit}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown = f?.place ?? place;
  const digits = f && d ? signed(temp(d.instant.temp, units)) : "–";
  const today = f?.days[Math.min(day, f.days.length - 1)];
  const official = warnings?.warnings.filter((w) => w.local) ?? [];
  const advisory = f ? deriveAdvisories(f)[0] : undefined;
  const south = shown ? facesSouth(d?.instant.time ?? Date.now() / 1000, shown.lat) : true;

  return (
    <section ref={ref} className="cover" id="top" aria-label="Current conditions">
      <div className="horizon" aria-hidden="true">
        {([[south ? "E" : "W", -1], [south ? "S" : "N", 0], [south ? "W" : "E", 1]] as const).map(([l, s]) => (
          <i key={s} style={{ left: `calc(var(--cx) + var(--unit) * ${s * REACH})` }}>{l}</i>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={shown?.id ?? "none"} className="cover-layer"
          initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -14 }} transition={{ duration: 0.5, ease }}
        >
          <p className="degrees" aria-hidden="true">{digits}<sup>°</sup></p>
        </motion.div>
      </AnimatePresence>

      <Sky />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={shown?.id ?? "none"} className="cover-text"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}
        >
          <div className="cover-place">
            <h1><button onClick={() => setSearch(true)} aria-label={`${shown?.name ?? "Loading"}. Change place.`}>{shown?.name ?? " "}</button></h1>
            <p className="where">
              {shown ? [shown.region !== shown.name && shown.region, shown.country].filter(Boolean).join(", ") || formatCoords(shown.lat, shown.lon) : "Reading the sky"}
            </p>
            <p className="story">{f && d ? narrate(f, d.start, day, units) : " "}</p>
            {(official.length > 0 || advisory) && (
              <a className="flag" href="#warnings" data-official={official.length > 0}>
                {official.length > 0
                  ? official.length > 1 ? `${official.length} official warnings here` : official[0].event
                  : `${advisory!.title} in the forecast`}
              </a>
            )}
          </div>

          <div className="cover-facts">
            <p className="condition" aria-live="off">
              {f && d ? describe(d.instant.code).label : " "}
              <span className="sr"> {f && d ? fmtTemp(d.instant.temp, units) : ""}</span>
            </p>
            <dl>
              <div><dt>Feels like</dt><dd>{f && d ? fmtTemp(d.instant.feels, units) : "–"}</dd></div>
              <div><dt>High</dt><dd>{today ? fmtTemp(today.max, units) : "–"}</dd></div>
              <div><dt>Low</dt><dd>{today ? fmtTemp(today.min, units) : "–"}</dd></div>
              <div><dt>Sunrise</dt><dd>{f && today && today.daylight > 0 && today.daylight < 86300 ? clock(today.sunrise, f.timezone) : "–"}</dd></div>
              <div><dt>Sunset</dt><dd>{f && today && today.daylight > 0 && today.daylight < 86300 ? clock(today.sunset, f.timezone) : "–"}</dd></div>
            </dl>
            <p className="cover-note">
              {f && d && today ? (d.night ? moonPhaseName(moonPhase(d.instant.time)) : today.daylight <= 0 ? "The sun does not rise today" : `${duration(today.daylight)} of daylight`) : " "}
            </p>
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
