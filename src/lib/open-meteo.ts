import type { AirColumn, Day, Forecast, HourlySeries, Place } from "./types";

const FORECAST = "https://api.open-meteo.com/v1/forecast";
const GEOCODE = "https://geocoding-api.open-meteo.com/v1/search";
const REVERSE = "https://nominatim.openstreetmap.org/reverse";

const CURRENT_VARS = [
  "temperature_2m", "apparent_temperature", "relative_humidity_2m", "precipitation",
  "weather_code", "cloud_cover", "pressure_msl", "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m",
];

/** Our field name -> provider variable. Single source of truth for request and parsing. */
const HOURLY_VARS: Record<Exclude<keyof HourlySeries, "time">, string> = {
  temp: "temperature_2m",
  feels: "apparent_temperature",
  humidity: "relative_humidity_2m",
  dewPoint: "dew_point_2m",
  pop: "precipitation_probability",
  precip: "precipitation",
  snowfall: "snowfall",
  code: "weather_code",
  pressure: "pressure_msl",
  cloud: "cloud_cover",
  cloudLow: "cloud_cover_low",
  cloudMid: "cloud_cover_mid",
  cloudHigh: "cloud_cover_high",
  visibility: "visibility",
  wind: "wind_speed_10m",
  windDir: "wind_direction_10m",
  gust: "wind_gusts_10m",
  uv: "uv_index",
};

const DAILY_VARS = [
  "weather_code", "temperature_2m_max", "temperature_2m_min", "sunrise", "sunset", "daylight_duration",
  "uv_index_max", "precipitation_sum", "precipitation_probability_max", "wind_speed_10m_max", "wind_gusts_10m_max",
];

export class WeatherError extends Error {
  constructor(message: string, readonly kind: "offline" | "limit" | "service" | "data") {
    super(message);
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new WeatherError("The weather service could not be reached. Check your connection and try again.", "offline");
  }
  if (res.status === 429)
    throw new WeatherError("The weather service is limiting requests. Wait a minute, then try again.", "limit");
  if (!res.ok) throw new WeatherError(`The weather service returned an error (${res.status}). Try again shortly.`, "service");
  return res.json() as Promise<T>;
}

type Series = Record<string, (number | null)[]>;
export interface RawForecast {
  elevation: number;
  timezone: string;
  timezone_abbreviation: string;
  current: Record<string, number>;
  hourly: Series;
  daily: Series;
}

export function buildForecastUrl(lat: number, lon: number) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    // The rolling window on day seven reaches into an eighth calendar day.
    forecast_days: "8",
    current: CURRENT_VARS.join(","),
    hourly: Object.values(HOURLY_VARS).join(","),
    daily: DAILY_VARS.join(","),
  });
  return `${FORECAST}?${q}`;
}

export function parseForecast(raw: RawForecast, place: Place, fetchedAt = Date.now()): Forecast {
  const time = raw.hourly?.time as number[] | undefined;
  if (!time?.length || typeof raw.current?.temperature_2m !== "number")
    throw new WeatherError("The weather service has no forecast for this location.", "data");

  // Some models end before the last requested day. Trim to the hours that carry a temperature
  // instead of filling the gap with anything invented.
  let n = time.length;
  while (n > 0 && raw.hourly.temperature_2m[n - 1] == null) n--;

  // A series the model omits becomes NaN, which every formatter prints as a dash. Never as zero.
  const hourly = { time: time.slice(0, n) } as HourlySeries;
  for (const [field, variable] of Object.entries(HOURLY_VARS)) {
    const values = raw.hourly[variable] ?? [];
    (hourly as unknown as Series)[field] = Array.from({ length: n }, (_, i) => values[i] ?? (field === "visibility" ? null : NaN));
  }

  const d = raw.daily as Record<string, number[]>;
  const days: Day[] = d.time
    .map((t, i) => ({
      time: t,
      code: d.weather_code[i],
      max: d.temperature_2m_max[i],
      min: d.temperature_2m_min[i],
      sunrise: d.sunrise[i],
      sunset: d.sunset[i],
      daylight: d.daylight_duration[i],
      uvMax: d.uv_index_max[i] ?? 0,
      precip: d.precipitation_sum[i] ?? 0,
      pop: d.precipitation_probability_max[i] ?? 0,
      windMax: d.wind_speed_10m_max[i] ?? 0,
      gustMax: d.wind_gusts_10m_max[i] ?? 0,
    }))
    .filter((day) => day.max != null && day.min != null)
    .slice(0, 7);

  const c = raw.current;
  return {
    place,
    timezone: raw.timezone,
    tzLabel: raw.timezone_abbreviation,
    elevation: raw.elevation,
    fetchedAt,
    hourly,
    days,
    current: {
      time: c.time,
      temp: c.temperature_2m,
      feels: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      precip: c.precipitation,
      code: c.weather_code,
      cloud: c.cloud_cover,
      pressure: c.pressure_msl,
      wind: c.wind_speed_10m,
      windDir: c.wind_direction_10m,
      gust: c.wind_gusts_10m,
    },
  };
}

const FRESH_MS = 10 * 60_000;
const forecastCache = new Map<string, { at: number; promise: Promise<Forecast> }>();
const placeKey = (p: Place) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

/** Shared, de-duplicated forecast request. Search prefetches through this, so choosing a result is instant. */
export function fetchForecast(place: Place, force = false): Promise<Forecast> {
  const key = placeKey(place);
  const hit = forecastCache.get(key);
  if (!force && hit && Date.now() - hit.at < FRESH_MS) return hit.promise.then((f) => ({ ...f, place }));
  const promise = getJson<RawForecast>(buildForecastUrl(place.lat, place.lon)).then((raw) => parseForecast(raw, place));
  forecastCache.set(key, { at: Date.now(), promise });
  promise.catch(() => forecastCache.delete(key));
  return promise;
}

/* ------------------------------------------------------------------ vertical profile */

export const LEVELS = [1000, 950, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200];
const columnCache = new Map<string, { at: number; promise: Promise<AirColumn> }>();

export function fetchAirColumn(place: Place): Promise<AirColumn> {
  const key = placeKey(place);
  const hit = columnCache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS * 3) return hit.promise;
  const vars = LEVELS.flatMap((l) => [`cloud_cover_${l}hPa`, `temperature_${l}hPa`, `geopotential_height_${l}hPa`]);
  const q = new URLSearchParams({
    latitude: place.lat.toFixed(4),
    longitude: place.lon.toFixed(4),
    timezone: "auto",
    timeformat: "unixtime",
    forecast_days: "8",
    hourly: vars.join(","),
  });
  const promise = getJson<RawForecast>(`${FORECAST}?${q}`).then((raw) => {
    const pick = (name: string, l: number) => raw.hourly[`${name}_${l}hPa`] ?? [];
    const levels = LEVELS.filter((l) => pick("geopotential_height", l).some((v) => v != null));
    if (levels.length < 4) throw new WeatherError("No vertical profile is available for this location.", "data");
    const grid = (name: string) => levels.map((l) => pick(name, l).map((v) => v ?? NaN));
    return {
      time: raw.hourly.time as number[],
      levels,
      cloud: grid("cloud_cover"),
      temp: grid("temperature"),
      height: grid("geopotential_height"),
      elevation: raw.elevation,
    };
  });
  columnCache.set(key, { at: Date.now(), promise });
  promise.catch(() => columnCache.delete(key));
  return promise;
}

/* ------------------------------------------------------------------ places */

interface RawPlace {
  id: number; name: string; latitude: number; longitude: number;
  country?: string; country_code?: string; admin1?: string; admin2?: string;
}

const searchCache = new Map<string, Place[]>();

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const key = query.trim().toLowerCase();
  const hit = searchCache.get(key);
  if (hit) return hit;
  const q = new URLSearchParams({ name: key, count: "7", language: "en", format: "json" });
  const raw = await getJson<{ results?: RawPlace[] }>(`${GEOCODE}?${q}`, signal);
  const places = (raw.results ?? []).map((r) => ({
    id: String(r.id), name: r.name, region: r.admin1, district: r.admin2,
    country: r.country, countryCode: r.country_code, lat: r.latitude, lon: r.longitude,
  }));
  searchCache.set(key, places);
  return places;
}

export const formatCoords = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;

/** Name a coordinate (map click, geolocation). Falls back to the coordinate itself, e.g. at sea. */
export async function reverseGeocode(lat: number, lon: number): Promise<Place> {
  const bare: Place = { id: `${lat.toFixed(3)},${lon.toFixed(3)}`, name: formatCoords(lat, lon), lat, lon };
  try {
    const q = new URLSearchParams({
      lat: lat.toFixed(3), lon: lon.toFixed(3), format: "jsonv2", zoom: "10", "accept-language": "en",
    });
    const r = await getJson<{ name?: string; address?: Record<string, string> }>(`${REVERSE}?${q}`);
    const a = r.address;
    if (!a) return bare;
    return {
      ...bare,
      name: a.city ?? a.town ?? a.village ?? a.municipality ?? r.name ?? a.county ?? bare.name,
      region: a.state ?? a.region ?? a.county,
      district: a.county ?? a.state_district,
      country: a.country,
      countryCode: a.country_code?.toUpperCase(),
    };
  } catch {
    return bare;
  }
}

/** First visit: the browser's time zone names a city. No permission prompt, no IP lookup. */
export async function placeFromTimezone(): Promise<Place> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  const legacy: Record<string, string> = { Calcutta: "Kolkata", Saigon: "Ho Chi Minh City", Katmandu: "Kathmandu", Rangoon: "Yangon" };
  const tail = zone.split("/").pop()?.replace(/_/g, " ") ?? "";
  const city = zone.includes("/") && !zone.startsWith("Etc") ? (legacy[tail] ?? tail) : "London";
  const [hit] = await searchPlaces(city);
  if (hit) return hit;
  const [fallback] = await searchPlaces("London");
  return fallback;
}

/* ------------------------------------------------------------------ map grid */

export interface GridPoint { lat: number; lon: number; temp: number; wind: number; windDir: number }

const gridCache = new Map<string, Promise<GridPoint[]>>();

export function fetchGrid(points: { lat: number; lon: number }[]): Promise<GridPoint[]> {
  const lats = points.map((p) => p.lat.toFixed(2)).join(",");
  const lons = points.map((p) => p.lon.toFixed(2)).join(",");
  const key = `${lats}|${lons}`;
  let hit = gridCache.get(key);
  if (!hit) {
    hit = getJson<{ latitude: number; longitude: number; current: Record<string, number> }[]>(
      `${FORECAST}?latitude=${lats}&longitude=${lons}&current=temperature_2m,wind_speed_10m,wind_direction_10m`,
    ).then((rows) =>
      rows.map((r, i) => ({
        ...points[i], temp: r.current.temperature_2m, wind: r.current.wind_speed_10m, windDir: r.current.wind_direction_10m,
      })),
    );
    gridCache.set(key, hit);
    hit.catch(() => gridCache.delete(key));
  }
  return hit;
}
