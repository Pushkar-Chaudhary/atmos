import type { Instant } from "@/lib/types";
import { moonPhase, moonPosition, sunPosition, type SkyPosition } from "@/lib/astro";
import { clamp, smoothstep } from "@/lib/math";
import { describe } from "@/lib/weather-codes";

/** Everything the renderer needs. Every number is traceable to a forecast value or to solar geometry. */
export interface SkyParams {
  low: number; mid: number; high: number;
  storm: number; rain: number; snow: number; fog: number;
  /** Signed on-screen drift, scene units per second */
  drift: number;
  sunX: number; sunY: number;
  moonX: number; moonY: number; moonPhase: number;
  night: number; golden: number; veil: number;
}

/** The scene's horizon in scene units. Bodies below it have set. */
export const HORIZON = -1;

/** Scene units from due south (or north) to due east and west on the horizon. */
export const REACH = 1.75;

/** The viewer looks toward the noon sun: south above the sun's latitude, north below it. */
export function facesSouth(unix: number, lat: number): boolean {
  const n = unix / 86400 + 2440587.5 - 2451545;
  const declination = 23.44 * Math.sin((2 * Math.PI * (n - 79.5)) / 365.25);
  return lat >= declination;
}

/**
 * Orthographic projection of the sky dome onto the vertical plane in front of the viewer. The sun
 * follows a true ellipse, with no jump when it passes near the zenith in the tropics.
 */
export function project(p: SkyPosition, south: boolean): { x: number; y: number } {
  const R = Math.PI / 180, facing = south ? 180 : 0;
  return {
    x: Math.cos(p.altitude * R) * Math.sin((p.azimuth - facing) * R) * REACH,
    y: HORIZON + Math.sin(p.altitude * R) * 2.05,
  };
}

export function skyParams(now: Instant, lat: number, lon: number): SkyParams {
  const sun = sunPosition(now.time, lat, lon);
  const moon = moonPosition(now.time, lat, lon);
  const south = facesSouth(now.time, lat);
  const s = project(sun, south), m = project(moon, south);
  const { family } = describe(now.code);
  const wet = Number.isFinite(now.precip) ? now.precip : 0;
  const amount = clamp(Math.sqrt(wet / 6));
  const facing = south ? 180 : 0;
  // Wind direction is where it blows FROM; project the motion vector on the screen's x axis.
  const along = Math.sin(((now.windDir + 180 - facing) * Math.PI) / 180) * -1;
  const pct = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback) / 100;
  const low = pct(now.cloudLow, now.cloud), mid = pct(now.cloudMid, 0), high = pct(now.cloudHigh, 0);
  return {
    low, mid, high,
    storm: family === "storm" ? 1 : family === "rain" ? 0.25 + amount * 0.45 : family === "snow" ? 0.15 : 0,
    rain: family === "snow" ? 0 : ["rain", "storm"].includes(family) || wet >= 0.1 ? Math.max(0.12, amount) : 0,
    snow: family === "snow" ? Math.max(0.25, amount) : 0,
    fog: family === "fog" ? 1 : now.visibility == null ? 0 : 1 - smoothstep(800, 6000, now.visibility),
    drift: along * (0.012 + clamp((now.wind || 0) / 70) * 0.09),
    sunX: s.x, sunY: s.y, moonX: m.x, moonY: m.y, moonPhase: moonPhase(now.time),
    night: 1 - smoothstep(-7, -1, sun.altitude),
    golden: 1 - smoothstep(2, 16, sun.altitude),
    veil: clamp(1 - (1 - low) * (1 - mid * 0.8) * (1 - high * 0.25)),
  };
}

/** Where the scene sits inside the cover, in CSS pixels. Shared by the canvas and the page layout. */
export function frame(w: number, h: number) {
  if (w < 760) return { cx: w * 0.56, horizon: h * 0.6, unit: Math.min(w / 4.1, h * 0.17) };
  const horizon = h * 0.62;
  return { cx: w * 0.665, horizon, unit: Math.min((horizon - 60) / 2.35, w / 7) };
}
