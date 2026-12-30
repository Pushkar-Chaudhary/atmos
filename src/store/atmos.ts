import { create } from "zustand";
import type { Forecast, Instant, Place, Units, WarningsResponse } from "@/lib/types";
import { fetchForecast, placeFromTimezone } from "@/lib/open-meteo";
import { instantAt, liveInstant, windowStart } from "@/lib/derive";
import { sunPosition } from "@/lib/astro";
import { clamp } from "@/lib/math";

export type Theme = "auto" | "paper" | "ink";

interface AtmosState {
  place: Place | null;
  forecast: Forecast | null;
  warnings: WarningsResponse | null;
  warningsFailed: boolean;
  status: "loading" | "ready" | "error";
  error: string | null;

  /** 0 = rolling 24 h from now, 1..6 = calendar day */
  day: number;
  /** Hours into the window; null means "live" */
  cursor: number | null;

  units: Units;
  theme: Theme;
  saved: Place[];
  searchOpen: boolean;

  boot: () => Promise<void>;
  setPlace: (p: Place) => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  setDay: (d: number) => void;
  setCursor: (c: number | null) => void;
  setUnits: (u: Units) => void;
  setTheme: (t: Theme) => void;
  setSearch: (open: boolean) => void;
}

const KEY = "atmos:v1";
interface Persisted { place?: Place; units?: Units; theme?: Theme; saved?: Place[] }
const read = (): Persisted => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
};
const write = (patch: Persisted) => {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); } catch { /* storage may be blocked */ }
};

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong while loading the forecast.");

export const useAtmos = create<AtmosState>((set, get) => {
  async function loadWarnings(place: Place) {
    set({ warnings: null, warningsFailed: false });
    const q = new URLSearchParams({
      lat: String(place.lat), lon: String(place.lon), cc: place.countryCode ?? "",
      names: [place.name, place.district, place.region].filter(Boolean).join("|"),
    });
    try {
      const res = await fetch(`/api/alerts?${q}`);
      if (!res.ok) throw new Error();
      const warnings = (await res.json()) as WarningsResponse;
      if (get().place?.id === place.id) set({ warnings });
    } catch {
      if (get().place?.id === place.id) set({ warningsFailed: true });
    }
  }

  return {
    place: null, forecast: null, warnings: null, warningsFailed: false, status: "loading", error: null,
    day: 0, cursor: null, units: "metric", theme: "auto", saved: [], searchOpen: false,

    async boot() {
      if (get().place) return;
      const p = read();
      set({ units: p.units ?? "metric", theme: p.theme ?? "auto", saved: p.saved ?? [], status: "loading", error: null });
      try {
        await get().setPlace(p.place ?? (await placeFromTimezone()));
      } catch (e) {
        set({ status: "error", error: message(e) });
      }
    },

    async setPlace(place) {
      set({ place, status: "loading", error: null, searchOpen: false });
      try {
        const forecast = await fetchForecast(place);
        if (get().place?.id !== place.id) return; // a newer choice won the race
        const saved = [place, ...get().saved.filter((s) => s.id !== place.id)].slice(0, 6);
        // Everything switches in one commit, so no section ever shows two places at once.
        set({ forecast, status: "ready", day: 0, cursor: null, saved });
        write({ place, saved });
        void loadWarnings(place);
      } catch (e) {
        if (get().place?.id === place.id) set({ status: "error", error: message(e) });
      }
    },

    async refresh(force = false) {
      const { place, status, forecast } = get();
      if (!place) return get().boot();
      if (status === "error" || !forecast) return get().setPlace(place);
      try {
        const next = await fetchForecast(place, force);
        if (get().place?.id === place.id) set({ forecast: next });
      } catch { /* keep the last good forecast; its age is always visible in the footer */ }
    },

    setDay: (day) => set({ day, cursor: day === 0 ? null : 13 }),
    setCursor: (c) => set({ cursor: c == null ? null : clamp(c, 0, 24) }),
    setUnits: (units) => { set({ units }); write({ units }); },
    setTheme: (theme) => { set({ theme }); write({ theme }); },
    setSearch: (searchOpen) => set({ searchOpen }),
  };
});

/* ------------------------------------------------------------------ derived, memoised by input identity */

let memo: { f: Forecast; day: number; cursor: number | null; minute: number; value: Derived } | null = null;
export interface Derived { start: number; position: number; instant: Instant; hours: number; night: boolean; sunAltitude: number }

/** One derivation shared by every component: window start, absolute position, and conditions there. */
export function derive(s: Pick<AtmosState, "forecast" | "day" | "cursor">): Derived | null {
  const f = s.forecast;
  if (!f) return null;
  const minute = Math.floor(Date.now() / 60_000);
  if (memo && memo.f === f && memo.day === s.day && memo.cursor === s.cursor && memo.minute === minute) return memo.value;
  const start = windowStart(f, s.day);
  const live = s.cursor == null && s.day === 0;
  const instant = live ? liveInstant(f) : instantAt(f, start + (s.cursor ?? 0));
  const position = clamp((instant.time - f.hourly.time[0]) / 3600, 0, f.hourly.time.length - 1);
  const sunAltitude = sunPosition(instant.time, f.place.lat, f.place.lon).altitude;
  const value = { start, position, instant, hours: clamp(position - start, 0, 24), sunAltitude, night: sunAltitude < -3 };
  memo = { f, day: s.day, cursor: s.cursor, minute, value };
  return value;
}
export const useDerived = () => useAtmos(derive);
