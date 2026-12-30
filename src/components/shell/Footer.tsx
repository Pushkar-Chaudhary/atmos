"use client";
import { useAtmos } from "@/store/atmos";
import { clock } from "@/lib/format";
import { formatCoords } from "@/lib/open-meteo";

export function Footer() {
  const { forecast: f, refresh } = useAtmos();
  return (
    <footer className="foot">
      <p className="foot-line">
        {f && <>Forecast for {formatCoords(f.place.lat, f.place.lon)}, {Math.round(f.elevation)} m above sea level. Loaded {clock(f.fetchedAt / 1000, f.timezone)} local time. </>}
        <button className="link" onClick={() => void refresh(true)}>Refresh</button>
      </p>
      <p>
        Weather data by <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0). Radar by <a href="https://www.rainviewer.com/">RainViewer</a>.
        Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, tiles by <a href="https://openfreemap.org/">OpenFreeMap</a>.
        Warnings by national services through MeteoAlarm, the US National Weather Service and NDMA SACHET.
      </p>
      <p>ATMOS is not a warning service. In an emergency, follow your local authorities.</p>
    </footer>
  );
}
