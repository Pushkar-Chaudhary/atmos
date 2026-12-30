import type { AirColumn } from "./types";
import { lerp } from "./math";

/** Bilinear sampling of the vertical profile: linear in time, linear in true geopotential height. */
export function sampleColumn(c: AirColumn, grid: number[][], position: number, metres: number): number | null {
  const i = Math.max(0, Math.min(Math.floor(position), c.time.length - 2));
  const t = Math.min(1, Math.max(0, position - i));
  let prevH = NaN, prevV = NaN;
  for (let l = 0; l < c.levels.length; l++) {
    const h = lerp(c.height[l][i], c.height[l][i + 1], t);
    const v = lerp(grid[l][i], grid[l][i + 1], t);
    if (!Number.isFinite(h) || !Number.isFinite(v)) continue;
    if (h >= metres) {
      if (!Number.isFinite(prevH)) return v; // below the lowest level: hold its value
      return lerp(prevV, v, (metres - prevH) / (h - prevH));
    }
    prevH = h; prevV = v;
  }
  return null;
}

/** Highest altitude at which the profile crosses 0 °C; null when the column is frozen to the ground. */
export function freezingLevel(c: AirColumn, position: number, ceiling = 12_000): number | null {
  let level: number | null = null;
  let below = sampleColumn(c, c.temp, position, c.elevation);
  for (let z = c.elevation + 100; z <= ceiling; z += 100) {
    const t = sampleColumn(c, c.temp, position, z);
    if (below != null && t != null && below > 0 && t <= 0) level = z - 100 * (t / (t - below));
    below = t;
  }
  return level;
}

export interface CloudBand { base: number; top: number }

/** Contiguous altitude bands where cloud cover is at least half. */
export function cloudBands(c: AirColumn, position: number, ceiling = 12_000): CloudBand[] {
  const bands: CloudBand[] = [];
  let open: CloudBand | null = null;
  for (let z = c.elevation; z <= ceiling; z += 100) {
    if ((sampleColumn(c, c.cloud, position, z) ?? 0) >= 50) {
      if (!open) bands.push((open = { base: z, top: z }));
      open.top = z;
    } else open = null;
  }
  return bands;
}
