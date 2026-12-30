import { describe, expect, test } from "vitest";
import { conditionRuns, deriveAdvisories, hazardOf, instantAt, narrate, windowStart } from "@/lib/derive";
import { parseForecast, type RawForecast } from "@/lib/open-meteo";
import { lerpAngle, monotonePath } from "@/lib/math";
import { fmtTemp } from "@/lib/format";

const T0 = 1_798_502_400; // a midnight, UTC
const place = { id: "x", name: "Test", lat: 50, lon: 0 };
function raw(over: Record<string, (i: number) => number | null> = {}): RawForecast {
  const N = 192;
  const col = (fn: (i: number) => number | null) => Array.from({ length: N }, (_, i) => fn(i));
  const base: Record<string, (i: number) => number | null> = {
    temperature_2m: () => 10, apparent_temperature: () => 9, relative_humidity_2m: () => 60, dew_point_2m: () => 3, precipitation_probability: () => 0,
    precipitation: () => 0, snowfall: () => 0, weather_code: () => 1, pressure_msl: () => 1015, cloud_cover: () => 10, cloud_cover_low: () => 0, cloud_cover_mid: () => 0,
    cloud_cover_high: () => 10, visibility: () => 20000, wind_speed_10m: () => 10, wind_direction_10m: () => 200, wind_gusts_10m: () => 20, uv_index: () => 1, ...over,
  };
  const day = (v: number) => Array(8).fill(v);
  return {
    elevation: 10, timezone: "UTC", timezone_abbreviation: "GMT",
    current: { time: T0, temperature_2m: 10, apparent_temperature: 9, relative_humidity_2m: 60, precipitation: 0, weather_code: 1, cloud_cover: 10, pressure_msl: 1015, wind_speed_10m: 10, wind_direction_10m: 200, wind_gusts_10m: 20 },
    hourly: { time: col((i) => T0 + i * 3600), ...Object.fromEntries(Object.entries(base).map(([k, f]) => [k, col(f)])) },
    daily: { time: Array.from({ length: 8 }, (_, i) => T0 + i * 86400), weather_code: day(1), temperature_2m_max: day(12), temperature_2m_min: day(5), sunrise: day(T0 + 28800), sunset: day(T0 + 57600), daylight_duration: day(28800), uv_index_max: day(1), precipitation_sum: day(0), precipitation_probability_max: day(0), wind_speed_10m_max: day(10), wind_gusts_10m_max: day(20) },
  };
}

describe("parsing", () => {
  test("trailing hours without data are trimmed, not filled", () => {
    const f = parseForecast(raw({ temperature_2m: (i) => (i < 150 ? 10 : null) }), place);
    expect(f.hourly.time).toHaveLength(150);
  });
  test("a missing value becomes NaN and prints as a dash, never as zero", () => {
    const f = parseForecast(raw({ uv_index: () => null }), place);
    expect(f.hourly.uv[0]).toBeNaN();
    expect(fmtTemp(NaN, "metric")).toBe("–");
  });
});

describe("time", () => {
  test("interpolates temperature and takes the short way round the compass", () => {
    const f = parseForecast(raw({ temperature_2m: (i) => i, wind_direction_10m: (i) => (i % 2 ? 10 : 350) }), place);
    expect(instantAt(f, 5.5).temp).toBeCloseTo(5.5);
    expect(instantAt(f, 4.5).windDir % 360).toBeCloseTo(0);
    expect(lerpAngle(350, 10, 0.25)).toBeCloseTo(355);
  });
  test("precipitation belongs to the hour in progress", () => {
    const f = parseForecast(raw({ precipitation: (i) => (i === 6 ? 2 : 0) }), place);
    expect(instantAt(f, 5.5).precip).toBe(2);
    expect(instantAt(f, 6.5).precip).toBe(0);
  });
  test("day windows start at local midnight; the last one stays inside the data", () => {
    const f = parseForecast(raw(), place);
    expect(f.hourly.time[windowStart(f, 2)]).toBe(f.days[2].time);
    expect(windowStart(f, 6) + 24).toBeLessThan(f.hourly.time.length);
  });
});

describe("narrative", () => {
  test("states when rain starts and stops", () => {
    const f = parseForecast(raw({ precipitation: (i) => (i >= 34 && i <= 36 ? 1 : 0), weather_code: (i) => (i >= 33 && i <= 36 ? 61 : 3) }), place);
    expect(narrate(f, 24, 1, "metric")).toContain("Rain from about 09:00 until 12:00.");
  });
  test("says dry when it is dry", () => {
    expect(narrate(parseForecast(raw(), place), 24, 1, "metric")).toBe("Dry all day. Temperature holds near 10°.");
  });
  test("merges equal hours into runs", () => {
    expect(conditionRuns([3, 3, 61, 61, 3]).map((r) => [r.from, r.to])).toEqual([[0, 2], [2, 4], [4, 5]]);
  });
});

test("advisories appear only past their thresholds", () => {
  const now = Math.floor(Date.now() / 3600_000) * 3600;
  const shift = (r: RawForecast) => { r.hourly.time = r.hourly.time.map((_, i) => now + i * 3600); return r; };
  expect(deriveAdvisories(parseForecast(shift(raw()), place))).toEqual([]);
  const hot = deriveAdvisories(parseForecast(shift(raw({ apparent_temperature: () => 42 })), place));
  expect(hot[0]).toMatchObject({ id: "heat", severity: "severe" });
});
test("hazards are recognised across languages", () => {
  expect([hazardOf("Avviso di neve"), hazardOf("Sturmböen"), hazardOf("Kovan tuulen varoitus"), hazardOf("Flash Flood Warning")]).toEqual(["snow", "wind", "wind", "flood"]);
});
test("the curve never overshoots its data", () => {
  const ys = monotonePath([[0, 0], [1, 0], [2, 10], [3, 10]]).match(/-?[\d.]+(?=[ C]|$)/g)!.map(Number);
  expect(Math.max(...ys)).toBeLessThanOrEqual(10);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
});
