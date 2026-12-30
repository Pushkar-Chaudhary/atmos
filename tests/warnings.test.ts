import { expect, test } from "vitest";
import { kmBetween, mentions, parseIst, parseMeteoAlarm, parseSachet } from "@/lib/warnings";

const q = { lat: 60.17, lon: 24.94, cc: "FI", names: ["Helsinki", "Uusimaa"] };

test("area names match whole words, ignoring accents", () => {
  expect(mentions("Uusimaa, Kymenlaakso", ["uusimaa"])).toBe(true);
  expect(mentions("Bouches-du-Rhône", ["Bouches-du-Rhone"])).toBe(true);
  expect(mentions("Newport", ["Port"])).toBe(false);
});
test("MeteoAlarm: English preferred, expired and green dropped, place matched", () => {
  const info = (language: string, event: string, expires: string, level = "2; yellow; Moderate") => ({ language, event, severity: "Moderate", expires, area: [{ areaDesc: "Uusimaa" }], parameter: [{ valueName: "awareness_level", value: level }] });
  const now = Date.parse("2026-12-29T00:00:00Z") / 1000;
  const out = parseMeteoAlarm({ warnings: [
    { alert: { identifier: "a", info: [info("fi-FI", "Tuulivaroitus", "2026-12-30T00:00:00Z"), info("en-GB", "Wind warning", "2026-12-30T00:00:00Z")] } },
    { alert: { identifier: "b", info: [info("en-GB", "Old", "2026-12-01T00:00:00Z")] } },
    { alert: { identifier: "c", info: [info("en-GB", "Green", "2026-12-30T00:00:00Z", "1; green; Minor")] } },
  ] }, q, now);
  expect(out.map((w) => [w.id, w.event, w.local])).toEqual([["a", "Wind warning", true]]);
});
test("SACHET: IST is parsed as India time and the centroid radius decides locality", () => {
  expect(parseIst("Tue Dec 29 11:01:00 IST 2026")).toBe(Date.parse("2026-12-29T05:31:00Z") / 1000);
  const [w] = parseSachet([{ identifier: 1, severity: "ALERT", severity_color: "orange", effective_start_time: "Tue Dec 29 11:01:00 IST 2026", effective_end_time: "Tue Dec 29 14:01:00 IST 2026", disaster_type: "Thunderstorm", area_description: "SITAMARHI", centroid: "85.68,26.42", area_covered: "4205", alert_source: "Bihar SDMA" }],
    { lat: 26.5, lon: 85.6, cc: "IN", names: ["X"] }, Date.parse("2026-12-29T06:00:00Z") / 1000);
  expect(w).toMatchObject({ local: true, severity: "severe" });
});
test("distance is right to about a percent", () => {
  expect(kmBetween(60.17, 24.94, 59.44, 24.75)).toBeGreaterThan(80);
  expect(kmBetween(60.17, 24.94, 59.44, 24.75)).toBeLessThan(83);
});
