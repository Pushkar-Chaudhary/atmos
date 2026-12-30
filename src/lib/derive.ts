import type { Forecast, HourlyKey, Instant, Severity, Units, Warning } from "./types";
import { clamp, lerp, lerpAngle } from "./math";
import { describe, isWet } from "./weather-codes";
import { clock, fmtTemp } from "./format";

export const WINDOW_HOURS = 24;

/** Index of the first hour of the visible window. Day 0 rolls from now; other days run midnight to midnight. */
export function windowStart(f: Forecast, day: number, now = Date.now() / 1000): number {
  const t = f.hourly.time;
  const last = Math.max(0, t.length - 1 - WINDOW_HOURS);
  const target = day === 0 ? now - 3599 : f.days[day].time;
  const i = t.findIndex((x) => x >= target);
  return clamp(i < 0 ? last : i, 0, last);
}

/** A copy of one series across the window, 25 points for 24 intervals. */
export const slice = (f: Forecast, key: HourlyKey, start: number) =>
  f.hourly[key].slice(start, start + WINDOW_HOURS + 1) as number[];

/** The atmosphere at a fractional hour. Continuous quantities interpolate; categorical ones snap. */
export function instantAt(f: Forecast, position: number): Instant {
  const h = f.hourly;
  const max = h.time.length - 1;
  const p = clamp(position, 0, max);
  const i = Math.min(Math.floor(p), max - 1);
  const t = p - i;
  const mix = (k: HourlyKey) => lerp(h[k][i] as number, h[k][i + 1] as number, t);
  const near = Math.round(p);
  const va = h.visibility[i], vb = h.visibility[i + 1];
  return {
    time: lerp(h.time[i], h.time[i + 1], t),
    temp: mix("temp"), feels: mix("feels"), humidity: mix("humidity"), dewPoint: mix("dewPoint"),
    pressure: mix("pressure"), wind: mix("wind"), gust: mix("gust"), uv: mix("uv"),
    cloud: mix("cloud"), cloudLow: mix("cloudLow"), cloudMid: mix("cloudMid"), cloudHigh: mix("cloudHigh"),
    windDir: lerpAngle(h.windDir[i], h.windDir[i + 1], t),
    visibility: va != null && vb != null ? lerp(va, vb, t) : (va ?? vb),
    code: h.code[near],
    // The provider sums precipitation over the PRECEDING hour, so the hour in progress is i + 1.
    precip: h.precip[i + 1], snowfall: h.snowfall[i + 1], pop: h.pop[i + 1],
    live: false,
  };
}

/** Current conditions, with fields the "current" block omits taken from the hourly forecast at this moment. */
export function liveInstant(f: Forecast): Instant {
  const now = clamp(Date.now() / 1000, f.current.time, f.current.time + 3600);
  const base = instantAt(f, (now - f.hourly.time[0]) / 3600);
  return { ...base, ...f.current, time: now, live: true };
}

/* ------------------------------------------------------------------ narrative */

export interface Run { from: number; to: number; code: number }

/** Merge consecutive hours of the same description into spans. */
export function conditionRuns(codes: number[]): Run[] {
  const runs: Run[] = [];
  for (let i = 0; i < codes.length; i++) {
    const last = runs.at(-1);
    if (last && describe(last.code).short === describe(codes[i]).short) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, code: codes[i] });
  }
  return runs;
}

const WET_MM = 0.1;

/** Two plain sentences composed only from forecast values. */
export function narrate(f: Forecast, start: number, day: number, u: Units): string {
  const time = f.hourly.time.slice(start, start + WINDOW_HOURS + 1);
  const precip = slice(f, "precip", start);
  const code = slice(f, "code", start);
  const temp = slice(f, "temp", start);
  const at = (i: number) => clock(time[i], f.timezone);

  // precip[i] covers the hour ending at i, so interval i-1 -> i.
  const wet = precip.map((v, i) => i > 0 && v >= WET_MM);
  const first = wet.indexOf(true);
  let sky: string;
  if (first < 0) sky = day === 0 ? "No rain or snow expected in the next 24 hours." : "Dry all day.";
  else {
    let end = first;
    while (end + 1 < wet.length && wet[end + 1]) end++;
    const near = code.slice(Math.max(0, first - 1), end + 1);
    const kind = near.some((c) => describe(c).family === "storm") ? "Thunderstorms"
      : near.some((c) => describe(c).family === "snow") ? "Snow" : "Rain";
    const verb = kind === "Thunderstorms" ? "continue" : "continues";
    const begins = first - 1;
    const reachesEnd = end >= wet.length - 1;
    if (begins <= 0) sky = reachesEnd ? `${kind} ${verb} through the ${day === 0 ? "next 24 hours" : "day"}.` : `${kind} until about ${at(end)}.`;
    else sky = `${kind} from about ${at(begins)}${reachesEnd ? "" : ` until ${at(end)}`}.`;
  }

  const hi = temp.indexOf(Math.max(...temp)), lo = temp.indexOf(Math.min(...temp));
  const range = temp[hi] - temp[lo];
  const heat = range < 2.5
    ? `Temperature holds near ${fmtTemp(temp[hi], u)}.`
    : hi > lo ? `Warming to ${fmtTemp(temp[hi], u)} by ${at(hi)}.` : `Falling to ${fmtTemp(temp[lo], u)} by ${at(lo)}.`;
  return `${sky} ${heat}`;
}

/** Pressure change over the three hours before a position, the standard "tendency". */
export function pressureTendency(f: Forecast, position: number): { delta: number; label: string } {
  const a = instantAt(f, Math.max(0, position - 3)).pressure;
  const b = instantAt(f, position).pressure;
  const delta = b - a;
  const label = Math.abs(delta) < 0.5 ? "Steady" : delta > 0 ? (delta > 3 ? "Rising fast" : "Rising") : delta < -3 ? "Falling fast" : "Falling";
  return { delta, label };
}

export const uvLabel = (v: number) => (v < 3 ? "Low" : v < 6 ? "Moderate" : v < 8 ? "High" : v < 11 ? "Very high" : "Extreme");

export function comfort(dew: number): string {
  if (dew < 0) return "Very dry air";
  if (dew < 10) return "Dry, crisp air";
  if (dew < 16) return "Comfortable";
  if (dew < 20) return "Humid";
  if (dew < 24) return "Muggy";
  return "Oppressive";
}

/* ------------------------------------------------------------------ model-derived advisories */

export type Hazard = "heat" | "cold" | "wind" | "rain" | "snow" | "ice" | "storm" | "fog" | "uv" | "flood" | "fire" | "other";

export const ADVICE: Record<Hazard, string[]> = {
  heat: ["Drink water before you feel thirsty.", "Avoid effort outdoors between 11:00 and 16:00.", "Check on older neighbours and never leave anyone in a parked car."],
  cold: ["Cover skin; frostbite can begin within half an hour.", "Dress in dry layers and keep hands and ears covered.", "Limit time outside for children and older people."],
  wind: ["Secure loose objects on balconies and in yards.", "Keep away from trees, scaffolding and shorelines.", "Allow extra room for lorries and cyclists."],
  rain: ["Avoid underpasses and low roads.", "Clear drains near your home if it is safe.", "Allow more time for travel."],
  snow: ["Travel only if you need to, and carry warm clothing.", "Clear snow in short sessions.", "Expect delays on roads and railways."],
  ice: ["Treat every pavement and bridge as icy.", "Wear shoes with grip and drive slowly.", "Watch for falling branches and lines."],
  storm: ["Go indoors when you hear thunder; stay 30 minutes after the last clap.", "Keep away from lone trees, water and metal fences.", "Unplug sensitive electronics."],
  fog: ["Use low beams, not high beams.", "Leave a longer gap to the vehicle ahead.", "Check ferry and flight status before leaving."],
  uv: ["Use SPF 30 or higher and reapply every two hours.", "Seek shade around midday.", "Wear a hat and sunglasses."],
  flood: ["Move to higher ground if water rises.", "Never walk or drive through flood water.", "Follow instructions from local authorities."],
  fire: ["Do not light fires outdoors.", "Prepare to leave early if told to.", "Keep windows closed if there is smoke."],
  other: ["Follow instructions from local authorities.", "Check again before you travel."],
};

/** Multilingual keyword match, because national feeds publish event names in local languages. */
export function hazardOf(text: string): Hazard {
  const t = text.toLowerCase();
  const table: [Hazard, RegExp][] = [
    ["flood", /flood|inond|hochwasser|inunda|tulva|cyclone|storm surge|tsunami/],
    ["storm", /thunder|lightning|gewitter|orage|torment|tornado|hail|ukkos/],
    ["ice", /\bice\b|icy|freezing rain|glaze|glatt|verglas|black ice/],
    ["snow", /snow|blizzard|winter storm|schnee|neige|nieve|neve|avalanche|winter weather/],
    ["fire", /fire|red flag|incend/],
    ["heat", /heat|high.temp|hitze|canicule|calor/],
    ["cold", /cold|low.temp|freeze|frost|wind chill|kälte|kylm/],
    ["wind", /wind|gale|small craft|squall|hurricane|typhoon|sturm|tuul/],
    ["fog", /fog|nebel|brouillard|nebbia|visibility|smoke|dust/],
    ["rain", /rain|regen|pluie|lluvia|pioggia|sade/],
  ];
  return table.find(([, re]) => re.test(t))?.[0] ?? "other";
}

export interface Advisory { id: Hazard; title: string; detail: string; severity: Severity; from: number; to: number }

/** Thresholds checked against the next 48 forecast hours. Always labelled as model-derived in the UI. */
export function deriveAdvisories(f: Forecast): Advisory[] {
  const h = f.hourly;
  const s = windowStart(f, 0);
  const e = Math.min(h.time.length, s + 49);
  const out: Advisory[] = [];
  const check = (id: Hazard, test: (i: number) => boolean, severe: (i: number) => boolean, title: string, detail: (idx: number[]) => string) => {
    const idx: number[] = [];
    for (let i = s; i < e; i++) if (test(i)) idx.push(i);
    if (!idx.length) return;
    out.push({ id, title, detail: detail(idx), severity: idx.some(severe) ? "severe" : "moderate", from: h.time[idx[0]], to: h.time[idx.at(-1)!] });
  };
  const peak = (idx: number[], k: HourlyKey, fn = Math.max) => fn(...idx.map((i) => h[k][i] as number));

  check("heat", (i) => h.feels[i] >= 35, (i) => h.feels[i] >= 41, "Heat stress", (x) => `Feels like ${Math.round(peak(x, "feels"))} °C at the peak.`);
  check("cold", (i) => h.feels[i] <= -20, (i) => h.feels[i] <= -30, "Severe cold", (x) => `Feels like −${Math.abs(Math.round(peak(x, "feels", Math.min)))} °C at the lowest.`);
  check("wind", (i) => h.gust[i] >= 62, (i) => h.gust[i] >= 90, "Strong gusts", (x) => `Gusts up to ${Math.round(peak(x, "gust") / 3.6)} m/s.`);
  check("storm", (i) => h.code[i] >= 95, (i) => h.code[i] >= 96, "Thunderstorms", () => "Lightning is possible, with sudden gusts.");
  check("ice", (i) => [56, 57, 66, 67].includes(h.code[i]), (i) => h.code[i] === 67, "Freezing rain", () => "Rain freezing on contact with the ground.");
  check("fog", (i) => h.visibility[i] != null && h.visibility[i]! < 500, (i) => h.visibility[i] != null && h.visibility[i]! < 100, "Dense fog", (x) => `Visibility down to ${Math.round(peak(x, "visibility", Math.min))} m.`);
  check("uv", (i) => h.uv[i] >= 8, (i) => h.uv[i] >= 11, "Very high UV", (x) => `UV index up to ${Math.round(peak(x, "uv"))}.`);
  check("rain", (i) => h.precip[i] >= 7.6 && describe(h.code[i]).family !== "snow", (i) => h.precip[i] >= 20, "Heavy rain", (x) => `Up to ${Math.round(peak(x, "precip"))} mm in one hour.`);
  check("snow", (i) => h.snowfall[i] >= 1.5, (i) => h.snowfall[i] >= 4, "Heavy snowfall", (x) => `Up to ${peak(x, "snowfall").toFixed(1)} cm in one hour.`);
  return out.sort((a, b) => Number(b.severity === "severe") - Number(a.severity === "severe") || a.from - b.from);
}

export const SEVERITY_RANK: Record<Severity, number> = { extreme: 4, severe: 3, moderate: 2, minor: 1 };
export const bySeverity = (a: Warning, b: Warning) =>
  Number(b.local) - Number(a.local) || SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || (a.onset ?? 0) - (b.onset ?? 0);

export { isWet };
