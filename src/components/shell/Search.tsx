"use client";
import { useEffect, useRef, useState } from "react";
import { LocateFixed, X } from "lucide-react";
import { useAtmos } from "@/store/atmos";
import { fetchForecast, formatCoords, reverseGeocode, searchPlaces } from "@/lib/open-meteo";
import type { Place } from "@/lib/types";

const where = (p: Place) => [p.region !== p.name && p.region, p.country].filter(Boolean).join(", ");

export function Search() {
  const { searchOpen, setSearch, setPlace, saved } = useAtmos();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [active, setActive] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select");
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); setSearch(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearch]);

  useEffect(() => {
    const d = dialog.current!;
    if (searchOpen && !d.open) { d.showModal(); setQ(""); setFound(null); setNote(null); setActive(0); input.current?.focus(); }
    if (!searchOpen && d.open) d.close();
  }, [searchOpen]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound(null); setNote(null); return; }
    const ctl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const r = await searchPlaces(term, ctl.signal);
        if (ctl.signal.aborted) return;
        setFound(r); setActive(0);
        setNote(r.length ? null : `No place called “${term}”. Check the spelling or try a larger town nearby.`);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setNote((e as Error).message);
      }
    }, 110);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [q]);

  const list = found ?? (q.trim().length < 2 ? saved : []);

  // Warm the cache for the highlighted place. By the time it is chosen, its forecast is usually here.
  const candidate = searchOpen ? list[active] : undefined;
  useEffect(() => {
    if (!candidate) return;
    const id = setTimeout(() => void fetchForecast(candidate).catch(() => {}), 160);
    return () => clearTimeout(id);
  }, [candidate]);

  const choose = (p?: Place) => { if (p) void setPlace(p); };

  function locate() {
    if (!navigator.geolocation) return setNote("This browser cannot share a location. Search for a place instead.");
    setNote("Waiting for your location…");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => choose(await reverseGeocode(coords.latitude, coords.longitude)),
      () => setNote("Your location was not shared. Search for a place instead."),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <dialog ref={dialog} className="search" aria-label="Find a place" onClose={() => setSearch(false)}>
      <div className="search-in">
        <div className="search-bar">
          <input
            ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a place" type="text"
            role="combobox" aria-expanded={list.length > 0} aria-controls="places" aria-autocomplete="list" aria-label="Place name"
            aria-activedescendant={list[active] ? `place-${active}` : undefined} autoComplete="off" spellCheck={false} enterKeyHint="search"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === "Enter") { e.preventDefault(); choose(list[active]); }
            }}
          />
          <button className="icon" onClick={() => setSearch(false)} aria-label="Close search"><X size={24} strokeWidth={1.4} /></button>
        </div>
        <button className="locate" onClick={locate}><LocateFixed size={17} strokeWidth={1.6} aria-hidden="true" />Use my location</button>
        {!found && list.length > 0 && <p className="search-cap">Recent places</p>}
        <ul id="places" role="listbox" aria-label="Places">
          {list.map((p, i) => (
            <li key={p.id} id={`place-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setActive(i)} onClick={() => choose(p)}>
              <span className="p-name">{p.name}</span><span className="p-where">{where(p)}</span><span className="p-at">{formatCoords(p.lat, p.lon)}</span>
            </li>
          ))}
        </ul>
        <p className="search-note" role="status">{note}</p>
      </div>
    </dialog>
  );
}
