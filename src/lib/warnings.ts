/**
 * Server-side adapters for official warning feeds. Each national feed has its own shape, language and
 * geography, so each gets one adapter that returns the same normalised `Warning[]`.
 */
import type { Severity, Warning, WarningsResponse } from "./types";
import { bySeverity } from "./derive";

export interface WarningQuery { lat: number; lon: number; cc: string; names: string[] }
type Result = Omit<WarningsResponse, "checkedAt">;

const REVALIDATE = 300;
async function feed(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": "atmos-weather-client", Accept: "application/geo+json, application/json" },
    next: { revalidate: REVALIDATE },
    signal: AbortSignal.timeout(12_000),
  } as RequestInit);
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
  return res.json();
}

const sev = (s?: string): Severity => {
  const v = s?.toLowerCase();
  return v === "extreme" || v === "severe" || v === "moderate" ? v : "minor";
};
const unix = (s?: string | null) => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isNaN(t) ? undefined : t / 1000;
};
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Whole-word match, so "Eure" does not match "Eure-et-Loir"'s neighbour "Leure". */
export function mentions(areas: string, names: string[]): boolean {
  const hay = ` ${fold(areas).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return names.some((n) => {
    const needle = fold(n).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return needle.length > 2 && hay.includes(` ${needle} `);
  });
}

/* ---------------- United States: National Weather Service, queried by exact point */
interface NwsAlert { properties: { id: string; event: string; severity: string; headline?: string; description?: string; instruction?: string; areaDesc: string; onset?: string; ends?: string; expires?: string; senderName: string } }

async function nws(q: WarningQuery): Promise<Result> {
  const raw = (await feed(`https://api.weather.gov/alerts/active?point=${q.lat.toFixed(4)},${q.lon.toFixed(4)}`)) as { features: NwsAlert[] };
  return {
    coverage: "point",
    source: { name: "US National Weather Service", url: "https://www.weather.gov" },
    warnings: raw.features.map(({ properties: p }) => ({
      id: p.id, event: p.event, severity: sev(p.severity), headline: p.headline, description: p.description,
      instruction: p.instruction ?? undefined, areas: p.areaDesc, onset: unix(p.onset), expires: unix(p.ends ?? p.expires),
      sender: p.senderName, local: true,
    })),
  };
}

/* ---------------- Europe: MeteoAlarm, one feed per country */
const METEOALARM: Record<string, string> = {
  AT: "austria", BE: "belgium", BA: "bosnia-herzegovina", BG: "bulgaria", HR: "croatia", CY: "cyprus", CZ: "czechia", DK: "denmark",
  EE: "estonia", FI: "finland", FR: "france", DE: "germany", GR: "greece", HU: "hungary", IS: "iceland", IE: "ireland", IL: "israel",
  IT: "italy", LV: "latvia", LT: "lithuania", LU: "luxembourg", MT: "malta", MD: "moldova", ME: "montenegro", NL: "netherlands",
  MK: "republic-of-north-macedonia", NO: "norway", PL: "poland", PT: "portugal", RO: "romania", RS: "serbia", SK: "slovakia",
  SI: "slovenia", ES: "spain", SE: "sweden", CH: "switzerland", UA: "ukraine", GB: "united-kingdom",
};
interface CapInfo { language?: string; event: string; severity: string; headline?: string; description?: string; instruction?: string; onset?: string; effective?: string; expires?: string; senderName?: string; web?: string; area?: { areaDesc: string }[]; parameter?: { value: string; valueName: string }[] }

export function parseMeteoAlarm(raw: { warnings?: { alert: { identifier: string; msgType?: string; info?: CapInfo[] } }[] }, q: WarningQuery, now = Date.now() / 1000): Warning[] {
  const out: Warning[] = [];
  for (const { alert } of raw.warnings ?? []) {
    if (alert.msgType === "Cancel" || !alert.info?.length) continue;
    const info = alert.info.find((i) => i.language?.toLowerCase().startsWith("en")) ?? alert.info[0];
    const expires = unix(info.expires);
    if (expires && expires < now) continue;
    // Awareness level 1 is "green": published by some services to say that nothing is happening.
    if (info.parameter?.some((p) => p.valueName === "awareness_level" && p.value.startsWith("1"))) continue;
    const areas = info.area?.map((a) => a.areaDesc).join(", ") ?? "";
    // Match names in every language version: place names from search may be local or English.
    const every = alert.info.flatMap((i) => i.area?.map((a) => a.areaDesc) ?? []).join(", ");
    out.push({
      id: alert.identifier, event: info.event, severity: sev(info.severity), headline: info.headline, description: info.description,
      instruction: info.instruction, areas, onset: unix(info.onset ?? info.effective), expires,
      sender: info.senderName ?? "MeteoAlarm member service", url: info.web?.startsWith("https://") ? info.web : undefined, local: mentions(every, q.names),
    });
  }
  return out;
}

/* ---------------- India: NDMA SACHET, integrated CAP feed with centroids */
interface Sachet { identifier: number; severity: string; severity_color?: string; effective_start_time: string; effective_end_time: string; disaster_type: string; area_description: string; warning_message?: string; centroid?: string; area_covered?: string; alert_source: string }

/** "Tue Dec 29 11:01:00 IST 2026" -> unix. IST is ambiguous to Date.parse, so it is made explicit. */
export function parseIst(s: string): number | undefined {
  const m = s.match(/^\w+ (\w+) (\d+) ([\d:]+) IST (\d{4})$/);
  return m ? unix(`${m[2]} ${m[1]} ${m[4]} ${m[3]} GMT+0530`) : unix(s);
}
export function kmBetween(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export function parseSachet(raw: Sachet[], q: WarningQuery, now = Date.now() / 1000): Warning[] {
  return raw.flatMap((a) => {
    const expires = parseIst(a.effective_end_time);
    if (expires && expires < now) return [];
    const [lon, lat] = (a.centroid ?? "").split(",").map(Number);
    const radius = Math.sqrt(Number(a.area_covered ?? 0) / Math.PI);
    const inside = Number.isFinite(lat) && Number.isFinite(lon) && kmBetween(q.lat, q.lon, lat, lon) <= radius;
    const color = a.severity_color?.toLowerCase();
    return [{
      id: String(a.identifier), event: a.disaster_type,
      severity: (color === "red" ? "extreme" : color === "orange" ? "severe" : color === "yellow" ? "moderate" : "minor") as Severity,
      description: a.warning_message, areas: a.area_description, onset: parseIst(a.effective_start_time), expires,
      sender: a.alert_source, local: inside || mentions(a.area_description, q.names),
    }];
  });
}

export async function officialWarnings(q: WarningQuery): Promise<Result> {
  if (["US", "PR", "GU", "VI", "AS", "MP"].includes(q.cc)) return nws(q);
  if (q.cc === "IN") {
    const raw = (await feed("https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails")) as Sachet[];
    return { coverage: "country", source: { name: "NDMA SACHET, India", url: "https://sachet.ndma.gov.in" }, warnings: parseSachet(raw, q).sort(bySeverity) };
  }
  const slug = METEOALARM[q.cc];
  if (slug) {
    const raw = (await feed(`https://feeds.meteoalarm.org/api/v1/warnings/feeds-${slug}`)) as Parameters<typeof parseMeteoAlarm>[0];
    return { coverage: "country", source: { name: "MeteoAlarm", url: "https://meteoalarm.org" }, warnings: parseMeteoAlarm(raw, q).sort(bySeverity) };
  }
  return { coverage: "none", source: null, warnings: [] };
}
