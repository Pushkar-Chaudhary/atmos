import { expect, test } from "vitest";
import { moonPhase, sunPosition } from "@/lib/astro";
import { facesSouth, project } from "@/sky/params";

const at = (iso: string) => Date.parse(iso) / 1000;

test("sun is overhead at the subsolar point on the equinox", () => {
  expect(sunPosition(at("2026-03-20T12:07:00Z"), 0, 0).altitude).toBeGreaterThan(89);
});
test("Helsinki midwinter noon sun sits near 6.4 degrees, due south", () => {
  const s = sunPosition(at("2026-12-21T10:18:00Z"), 60.17, 24.94);
  expect(s.altitude).toBeCloseTo(6.4, 0);
  expect(Math.abs(s.azimuth - 180)).toBeLessThan(2);
});
test("moon phase matches known new and full moons", () => {
  const fresh = moonPhase(at("2024-01-11T11:57:00Z"));
  expect(Math.min(fresh, 1 - fresh)).toBeLessThan(0.02);
  expect(moonPhase(at("2024-01-25T17:54:00Z"))).toBeCloseTo(0.5, 1);
});
test("the morning sun is on the left in the north and on the right in the south", () => {
  expect(facesSouth(at("2026-12-29T00:00:00Z"), -6)).toBe(true); // Jakarta in December: the noon sun is to the south
  expect(facesSouth(at("2026-12-29T00:00:00Z"), -34)).toBe(false);
  expect(project({ altitude: 10, azimuth: 90 }, true).x).toBeLessThan(0);
  expect(project({ altitude: 10, azimuth: 90 }, false).x).toBeGreaterThan(0);
});
