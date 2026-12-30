/**
 * Low-precision solar and lunar positions (Meeus, abridged). Accurate to a fraction of a
 * degree, which is far finer than the scene can show.
 */
const RAD = Math.PI / 180;
const OBLIQUITY = 23.4397 * RAD;
const daysSinceJ2000 = (unix: number) => unix / 86400 + 2440587.5 - 2451545;

export interface SkyPosition {
  /** Degrees above the horizon */
  altitude: number;
  /** Degrees clockwise from north */
  azimuth: number;
}

function toHorizontal(d: number, lat: number, lon: number, ra: number, dec: number): SkyPosition {
  const sidereal = (280.16 + 360.9856235 * d) * RAD + lon * RAD;
  const H = sidereal - ra;
  const phi = lat * RAD;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const azimuth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { altitude: altitude / RAD, azimuth: (azimuth / RAD + 180 + 360) % 360 };
}

const rightAscension = (l: number, b: number) =>
  Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
const declination = (l: number, b: number) =>
  Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));

function sunLongitude(d: number) {
  const M = (357.5291 + 0.98560028 * d) * RAD;
  const C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
  return M + C + 102.9372 * RAD + Math.PI;
}

export function sunPosition(unix: number, lat: number, lon: number): SkyPosition {
  const d = daysSinceJ2000(unix);
  const l = sunLongitude(d);
  return toHorizontal(d, lat, lon, rightAscension(l, 0), declination(l, 0));
}

function moonEcliptic(d: number) {
  const L = (218.316 + 13.176396 * d) * RAD;
  const M = (134.963 + 13.064993 * d) * RAD;
  const F = (93.272 + 13.22935 * d) * RAD;
  return { l: L + 6.289 * RAD * Math.sin(M), b: 5.128 * RAD * Math.sin(F) };
}

export function moonPosition(unix: number, lat: number, lon: number): SkyPosition {
  const d = daysSinceJ2000(unix);
  const { l, b } = moonEcliptic(d);
  return toHorizontal(d, lat, lon, rightAscension(l, b), declination(l, b));
}

/** Phase in turns: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export function moonPhase(unix: number): number {
  const d = daysSinceJ2000(unix);
  const elongation = (moonEcliptic(d).l - sunLongitude(d)) / (2 * Math.PI);
  return ((elongation % 1) + 1) % 1;
}

export function moonPhaseName(p: number): string {
  if (p < 0.03 || p > 0.97) return "New moon";
  if (p < 0.22) return "Waxing crescent";
  if (p < 0.28) return "First quarter";
  if (p < 0.47) return "Waxing gibbous";
  if (p < 0.53) return "Full moon";
  if (p < 0.72) return "Waning gibbous";
  if (p < 0.78) return "Last quarter";
  return "Waning crescent";
}
