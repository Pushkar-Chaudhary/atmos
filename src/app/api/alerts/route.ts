import { NextRequest, NextResponse } from "next/server";
import { officialWarnings } from "@/lib/warnings";

/** GET /api/alerts?lat&lon&cc&names=a|b. Proxies feeds that do not allow cross-origin reads. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const lat = Number(p.get("lat") ?? NaN);
  const lon = Number(p.get("lon") ?? NaN);
  const cc = (p.get("cc") ?? "").toUpperCase();
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || (cc && !/^[A-Z]{2}$/.test(cc)))
    return NextResponse.json({ error: "Invalid location." }, { status: 400 });
  const names = (p.get("names") ?? "").slice(0, 200).split("|").filter(Boolean).slice(0, 5);

  try {
    const result = await officialWarnings({ lat, lon, cc, names });
    return NextResponse.json(
      { ...result, checkedAt: Date.now() / 1000 },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch {
    return NextResponse.json({ error: "The official warning service did not respond." }, { status: 502 });
  }
}
