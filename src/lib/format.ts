import type { Units } from "./types";

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, key: string, opts: Intl.DateTimeFormatOptions) {
  const k = `${tz}|${key}`;
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...opts })));
  return f;
}
const d = (unix: number) => new Date(unix * 1000);

export const clock = (unix: number, tz: string) => fmt(tz, "clock", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d(unix));
export const hour = (unix: number, tz: string) => Number(fmt(tz, "hour", { hour: "2-digit", hourCycle: "h23" }).format(d(unix)));
export const weekday = (unix: number, tz: string) => fmt(tz, "wd", { weekday: "long" }).format(d(unix));
export const weekdayShort = (unix: number, tz: string) => fmt(tz, "wds", { weekday: "short" }).format(d(unix));
export const dayMonth = (unix: number, tz: string) => fmt(tz, "dm", { day: "numeric", month: "long" }).format(d(unix));

/** Typographic minus, never "-0". */
export const NONE = "–";
export const signed = (v: number, digits = 0) => {
  if (!Number.isFinite(v)) return NONE;
  const s = Math.abs(v).toFixed(digits);
  return v < 0 && Number(s) !== 0 ? `−${s}` : s;
};

export const temp = (c: number, u: Units) => (u === "imperial" ? c * 1.8 + 32 : c);
export const fmtTemp = (c: number, u: Units) => (Number.isFinite(c) ? `${signed(temp(c, u))}°` : NONE);
export const fmtPct = (v: number) => (Number.isFinite(v) ? `${Math.round(v)}%` : NONE);

export const speed = (kmh: number, u: Units) => (u === "imperial" ? kmh / 1.609344 : kmh / 3.6);
export const speedUnit = (u: Units) => (u === "imperial" ? "mph" : "m/s");
export const fmtSpeed = (kmh: number, u: Units) => !Number.isFinite(kmh) ? NONE : `${Math.round(speed(kmh, u))} ${speedUnit(u)}`;

export const distance = (m: number, u: Units) => {
  const v = u === "imperial" ? m / 1609.344 : m / 1000;
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u === "imperial" ? "mi" : "km"}`;
};
export const altitude = (m: number, u: Units) =>
  u === "imperial" ? `${(Math.round((m * 3.28084) / 100) * 100).toLocaleString("en-US")} ft` : `${(m / 1000).toFixed(1)} km`;
export const pressure = (hpa: number, u: Units) => !Number.isFinite(hpa) ? NONE : (u === "imperial" ? (hpa * 0.02953).toFixed(2) : String(Math.round(hpa)));
export const pressureUnit = (u: Units) => (u === "imperial" ? "inHg" : "hPa");
export const rain = (mm: number, u: Units) => !Number.isFinite(mm) ? NONE : (u === "imperial" ? `${(mm / 25.4).toFixed(2)} in` : `${mm < 10 ? mm.toFixed(1) : Math.round(mm)} mm`);

const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export const duration = (sec: number) => `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`;
