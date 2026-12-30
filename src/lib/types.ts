/** Domain types. Everything is stored in SI-ish metric units; conversion happens only at render. */

export interface Place {
  id: string;
  name: string;
  /** Admin region, e.g. "Uusimaa" */
  region?: string;
  /** Smaller administrative area, used to match official warnings */
  district?: string;
  country?: string;
  countryCode?: string;
  lat: number;
  lon: number;
}

/** Hourly series, structure-of-arrays: index i of every array is the same hour. */
export interface HourlySeries {
  /** Unix seconds */
  time: number[];
  temp: number[];
  feels: number[];
  humidity: number[];
  dewPoint: number[];
  pop: number[];
  precip: number[];
  snowfall: number[];
  code: number[];
  pressure: number[];
  cloud: number[];
  cloudLow: number[];
  cloudMid: number[];
  cloudHigh: number[];
  /** Metres, null where the model does not supply it */
  visibility: (number | null)[];
  wind: number[];
  windDir: number[];
  gust: number[];
  uv: number[];
}

export type HourlyKey = Exclude<keyof HourlySeries, "time">;

export interface Day {
  time: number;
  code: number;
  max: number;
  min: number;
  sunrise: number;
  sunset: number;
  daylight: number;
  uvMax: number;
  precip: number;
  pop: number;
  windMax: number;
  gustMax: number;
}

export interface Observation {
  time: number;
  temp: number;
  feels: number;
  humidity: number;
  precip: number;
  code: number;
  cloud: number;
  pressure: number;
  wind: number;
  windDir: number;
  gust: number;
}

export interface Forecast {
  place: Place;
  timezone: string;
  tzLabel: string;
  elevation: number;
  fetchedAt: number;
  current: Observation;
  hourly: HourlySeries;
  days: Day[];
}

/** Everything the interface needs to know about one instant. */
export interface Instant extends Observation {
  dewPoint: number;
  pop: number;
  snowfall: number;
  cloudLow: number;
  cloudMid: number;
  cloudHigh: number;
  visibility: number | null;
  uv: number;
  /** true when these are the provider's current conditions, not a forecast hour */
  live: boolean;
}

export interface AirColumn {
  time: number[];
  /** Pressure levels, hPa, ground first */
  levels: number[];
  /** [level][hour] */
  cloud: number[][];
  temp: number[][];
  height: number[][];
  elevation: number;
}

export type Severity = "minor" | "moderate" | "severe" | "extreme";

export interface Warning {
  id: string;
  event: string;
  severity: Severity;
  headline?: string;
  description?: string;
  instruction?: string;
  areas: string;
  onset?: number;
  expires?: number;
  sender: string;
  url?: string;
  /** True when the warning explicitly covers the selected place */
  local: boolean;
}

export interface WarningsResponse {
  coverage: "point" | "country" | "none";
  source: { name: string; url: string } | null;
  checkedAt: number;
  warnings: Warning[];
}

export type Units = "metric" | "imperial";
