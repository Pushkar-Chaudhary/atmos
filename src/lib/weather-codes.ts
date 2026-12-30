export type Family = "clear" | "cloud" | "fog" | "rain" | "snow" | "storm";

/** WMO 4677 subset used by Open-Meteo. `short` is what fits inside the 24-hour strip. */
const CODES: Record<number, { label: string; short: string; family: Family }> = {
  0: { label: "Clear", short: "Clear", family: "clear" },
  1: { label: "Mostly clear", short: "Mostly clear", family: "clear" },
  2: { label: "Partly cloudy", short: "Part cloud", family: "cloud" },
  3: { label: "Overcast", short: "Overcast", family: "cloud" },
  45: { label: "Fog", short: "Fog", family: "fog" },
  48: { label: "Freezing fog", short: "Freezing fog", family: "fog" },
  51: { label: "Light drizzle", short: "Drizzle", family: "rain" },
  53: { label: "Drizzle", short: "Drizzle", family: "rain" },
  55: { label: "Heavy drizzle", short: "Drizzle", family: "rain" },
  56: { label: "Freezing drizzle", short: "Freezing drizzle", family: "rain" },
  57: { label: "Heavy freezing drizzle", short: "Freezing drizzle", family: "rain" },
  61: { label: "Light rain", short: "Light rain", family: "rain" },
  63: { label: "Rain", short: "Rain", family: "rain" },
  65: { label: "Heavy rain", short: "Heavy rain", family: "rain" },
  66: { label: "Freezing rain", short: "Freezing rain", family: "rain" },
  67: { label: "Heavy freezing rain", short: "Freezing rain", family: "rain" },
  71: { label: "Light snow", short: "Light snow", family: "snow" },
  73: { label: "Snow", short: "Snow", family: "snow" },
  75: { label: "Heavy snow", short: "Heavy snow", family: "snow" },
  77: { label: "Snow grains", short: "Snow grains", family: "snow" },
  80: { label: "Light showers", short: "Showers", family: "rain" },
  81: { label: "Showers", short: "Showers", family: "rain" },
  82: { label: "Violent showers", short: "Violent showers", family: "rain" },
  85: { label: "Snow showers", short: "Snow showers", family: "snow" },
  86: { label: "Heavy snow showers", short: "Snow showers", family: "snow" },
  95: { label: "Thunderstorm", short: "Thunder", family: "storm" },
  96: { label: "Thunderstorm with hail", short: "Thunder, hail", family: "storm" },
  99: { label: "Thunderstorm with heavy hail", short: "Thunder, hail", family: "storm" },
};

export const describe = (code: number) => CODES[code] ?? { label: "Unclassified", short: "Unclassified", family: "cloud" as Family };
export const isWet = (code: number) => ["rain", "snow", "storm"].includes(describe(code).family);
