"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { useAtmos, useDerived } from "@/store/atmos";
import { Header } from "./shell/Header";
import { Search } from "./shell/Search";
import { Ruler } from "./shell/Ruler";
import { Footer } from "./shell/Footer";
import { Cover } from "./cover/Cover";
import { DaySection } from "./day/DaySection";
import { WeekSection } from "./week/WeekSection";
import { AirSection } from "./air/AirSection";
import { ReadingsSection } from "./air/ReadingsSection";
import { WarningsSection } from "./warnings/WarningsSection";
import { useSeen } from "./hooks";

const WeatherMap = dynamic(() => import("./map/WeatherMap").then((m) => m.WeatherMap), { ssr: false });

export function Atmos() {
  const { boot, refresh, theme, status, forecast, error } = useAtmos();
  const derived = useDerived();
  const [mapRef, mapNear] = useSeen<HTMLDivElement>("600px");

  useEffect(() => { void boot(); }, [boot]);

  // Ten-minute refresh, only while someone is looking.
  useEffect(() => {
    const tick = () => { if (!document.hidden) void refresh(); };
    const id = setInterval(tick, 5 * 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [refresh]);

  // Paper by day, ink by night: the page follows the sun at the selected place and time.
  const tone = theme === "auto" ? (derived ? (derived.night ? "ink" : "paper") : null) : theme;
  useEffect(() => {
    if (!tone) return;
    document.documentElement.dataset.theme = tone;
    try { localStorage.setItem("atmos:tone", tone); } catch { /* optional */ }
  }, [tone]);

  const pending = !forecast;
  return (
    <MotionConfig reducedMotion="user">
      <a className="skip" href="#hours">Skip to forecast</a>
      <Header />
      <main data-busy={status === "loading" && !pending} aria-busy={status === "loading"}>
        {status === "error" && (
          <div className="fault" role="alert">
            <p>{error}</p>
            <button className="link" onClick={() => void refresh(true)}>Try again</button>
          </div>
        )}
        <Cover />
        <DaySection />
        <WeekSection />
        <AirSection />
        <ReadingsSection />
        <div ref={mapRef} id="map" className="map-host">{mapNear && forecast && <WeatherMap tone={tone ?? "paper"} />}</div>
        <WarningsSection />
      </main>
      <Footer />
      <Ruler />
      <Search />
    </MotionConfig>
  );
}
