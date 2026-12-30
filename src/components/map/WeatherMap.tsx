"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { Minus, Pause, Play, Plus } from "lucide-react";
import { useAtmos } from "@/store/atmos";
import { fetchGrid, reverseGeocode } from "@/lib/open-meteo";
import { clock, fmtTemp, speed, speedUnit } from "@/lib/format";
import { clamp } from "@/lib/math";
import { mapStyle } from "./style";
import { RADAR_SCALE } from "./radar-scale";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

type Layer = "radar" | "temp" | "wind";
interface Frame { time: number; path: string }
const LAYERS: [Layer, string][] = [["radar", "Rain radar"], ["temp", "Temperature"], ["wind", "Wind"]];

export function WeatherMap({ tone }: { tone: "paper" | "ink" }) {
  const { forecast, setPlace, units } = useAtmos();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pin = useRef<maplibregl.Marker | null>(null);
  const [layer, setLayer] = useState<Layer>("radar");
  const [frames, setFrames] = useState<{ host: string; list: Frame[] } | null>(null);
  const [frameAt, setFrameAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [styled, setStyled] = useState(0);
  const place = forecast!.place;
  const tz = forecast!.timezone;

  useEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!, style: mapStyle(tone), center: [place.lon, place.lat], zoom: 5, minZoom: 2, maxZoom: 10,
      attributionControl: { compact: true }, cooperativeGestures: true, dragRotate: false, pitchWithRotate: false,
    });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.on("style.load", () => setStyled((n) => n + 1));
    m.on("click", async (e) => {
      const { lat, lng } = e.lngLat.wrap();
      setNote("Finding that place…");
      await setPlace(await reverseGeocode(lat, lng));
      setNote(null);
    });
    const el = document.createElement("div");
    el.className = "map-pin";
    pin.current = new maplibregl.Marker({ element: el }).setLngLat([place.lon, place.lat]).addTo(m);
    return () => { m.remove(); map.current = null; };
    // The map is created once; place and tone changes are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstTone = useRef(tone);
  useEffect(() => {
    if (firstTone.current === tone) return;
    firstTone.current = tone;
    map.current?.setStyle(mapStyle(tone), { diff: false });
  }, [tone]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    pin.current?.setLngLat([place.lon, place.lat]);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const to = { center: [place.lon, place.lat] as [number, number], zoom: Math.max(m.getZoom(), 4.5) };
    if (still) m.jumpTo(to); else m.easeTo({ ...to, duration: 1100 });
  }, [place.id, place.lat, place.lon]);

  /* -------- radar: observed frames only, never a guess */
  useEffect(() => {
    if (layer !== "radar") return;
    let stale = false;
    const load = () => fetch("https://api.rainviewer.com/public/weather-maps.json").then((r) => r.json()).then((j) => {
      if (stale) return;
      const list = j.radar.past as Frame[];
      setFrames({ host: j.host, list });
      setFrameAt(list.length - 1);
    }).catch(() => !stale && setNote("Radar images are not available right now."));
    void load();
    const id = setInterval(load, 10 * 60_000);
    return () => { stale = true; clearInterval(id); setPlaying(false); };
  }, [layer]);

  useEffect(() => {
    const m = map.current;
    if (!m || !styled || !m.isStyleLoaded() && !m.getSource("osm")) return;
    const ids = layer === "radar" && frames ? frames.list.map((f) => `radar-${f.time}`) : [];
    for (const l of m.getStyle().layers) if (l.id.startsWith("radar-") && !ids.includes(l.id)) { m.removeLayer(l.id); m.removeSource(l.id); }
    if (layer !== "radar" || !frames) return;
    frames.list.forEach((f, i) => {
      const id = `radar-${f.time}`;
      // Load the frame in view at once; the others only when the animation is started.
      if (!m.getSource(id) && (i === frameAt || playing)) {
        m.addSource(id, { type: "raster", tiles: [`${frames.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`], tileSize: 256, maxzoom: 7 });
        m.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0, "raster-opacity-transition": { duration: 180, delay: 0 } } }, "country");
      }
      if (m.getLayer(id)) m.setPaintProperty(id, "raster-opacity", i === frameAt ? 0.78 : 0);
    });
  }, [layer, frames, frameAt, playing, styled]);

  useEffect(() => {
    if (!playing || !frames) return;
    const id = setInterval(() => setFrameAt((i) => (i + 1) % frames.list.length), 550);
    return () => clearInterval(id);
  }, [playing, frames]);

  // Place names step back when the map carries figures of its own.
  useEffect(() => {
    const m = map.current;
    if (!m || !styled) return;
    for (const id of ["country", "city", "town"]) if (m.getLayer(id)) m.setPaintProperty(id, "text-opacity", layer === "radar" ? 1 : 0.4);
  }, [layer, styled]);

  /* -------- temperature and wind: a grid of real model points, set as type on the map */
  const draw = useCallback(() => {
    const m = map.current;
    if (!m || layer === "radar") return () => {};
    let stale = false;
    const markers: maplibregl.Marker[] = [];
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const cols = Math.min(8, Math.max(3, Math.floor(w / 150))), rows = Math.min(6, Math.max(3, Math.floor(h / 125)));
    const snap = Math.max(0.25, 2 ** (4 - Math.round(m.getZoom())) * 0.5);
    const seen = new Set<string>();
    const pts: { lat: number; lon: number }[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const g = m.unproject([((c + 0.5) / cols) * w, ((r + 0.5) / rows) * h]).wrap();
      const lat = clamp(Math.round(g.lat / snap) * snap, -85, 85), lon = Math.round(g.lng / snap) * snap;
      const key = `${lat},${lon}`;
      if (!seen.has(key) && Math.abs(lon) <= 180) { seen.add(key); pts.push({ lat, lon }); }
    }
    fetchGrid(pts).then((grid) => {
      if (stale) return;
      setNote(null);
      for (const g of grid) {
        const el = document.createElement("div");
        el.className = `map-mark ${layer}`;
        if (layer === "temp") { el.textContent = fmtTemp(g.temp, units); el.dataset.hot = String(g.temp >= 30); }
        else {
          const len = 10 + clamp(g.wind / 70) * 22;
          el.innerHTML = `<svg width="40" height="40" viewBox="-20 -20 40 40"><path transform="rotate(${Number(g.windDir) + 180})" d="M0 ${len / 2}V${-len / 2}M-4 ${-len / 2 + 5}L0 ${-len / 2}L4 ${-len / 2 + 5}"/></svg>`;
          const s = document.createElement("span");
          s.textContent = String(Math.round(speed(g.wind, units)));
          el.append(s);
        }
        markers.push(new maplibregl.Marker({ element: el }).setLngLat([g.lon, g.lat]).addTo(m));
      }
    }).catch((e: Error) => !stale && setNote(e.message));
    return () => { stale = true; markers.forEach((k) => k.remove()); };
  }, [layer, units]);

  useEffect(() => {
    const m = map.current;
    if (!m || layer === "radar") return;
    let clear = draw(), timer = 0;
    const moved = () => { clearTimeout(timer); timer = window.setTimeout(() => { clear(); clear = draw(); }, 350); };
    m.on("moveend", moved);
    return () => { clearTimeout(timer); m.off("moveend", moved); clear(); };
  }, [draw, layer]);

  const frame = frames?.list[frameAt];
  return (
    <section className="map" aria-labelledby="map-h">
      <div ref={box} className="map-box" />
      <div className="map-panel">
        <h2 id="map-h">Around {place.name}</h2>
        <div className="map-layers" role="radiogroup" aria-label="Map layer">
          {LAYERS.map(([k, l]) => <button key={k} role="radio" aria-checked={layer === k} onClick={() => { setNote(null); setLayer(k); }}>{l}</button>)}
        </div>
        {layer === "radar" && (
          <>
            <div className="radar">
              <button className="icon" onClick={() => setPlaying((p) => !p)} disabled={!frame} aria-label={playing ? "Pause radar" : "Play the last two hours of radar"}>
                {playing ? <Pause size={18} strokeWidth={1.6} /> : <Play size={18} strokeWidth={1.6} />}
              </button>
              <input type="range" min={0} max={Math.max(0, (frames?.list.length ?? 1) - 1)} value={frameAt} disabled={!frame} aria-label="Radar time"
                aria-valuetext={frame ? clock(frame.time, tz) : "Loading"} onChange={(e) => { setPlaying(false); setFrameAt(Number(e.target.value)); }} />
              <time>{frame ? clock(frame.time, tz) : "–"}</time>
            </div>
            <div className="legend" role="img" aria-label="Radar colours from light to violent precipitation">
              <div>{RADAR_SCALE.map((s) => <i key={s.dbz} style={{ background: s.color }} />)}</div>
              <p><span>Light</span><span>Moderate</span><span>Heavy</span></p>
            </div>
            <p className="map-hint">Observed radar, last two hours. Areas without radar stay blank.</p>
          </>
        )}
        {layer === "temp" && <p className="map-hint">Air temperature now, 2 m above ground. Values from 30 °C are marked in amber.</p>}
        {layer === "wind" && <p className="map-hint">Wind now, 10 m above ground, in {speedUnit(units)}. Arrows point where the wind blows; longer is stronger.</p>}
        <p className="map-hint">Select any point to read its weather.</p>
        <p className="map-note" role="status">{note}</p>
      </div>
      <div className="map-zoom">
        <button className="icon" onClick={() => map.current?.zoomIn()} aria-label="Zoom in"><Plus size={18} strokeWidth={1.6} /></button>
        <button className="icon" onClick={() => map.current?.zoomOut()} aria-label="Zoom out"><Minus size={18} strokeWidth={1.6} /></button>
      </div>
    </section>
  );
}
