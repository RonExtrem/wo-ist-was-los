import type { NextRequest } from "next/server";
import { zaehleKategorien } from "@/lib/events-server";

function liste(v: string | null): string[] | undefined {
  const l = v?.split(",").map((s) => s.trim()).filter(Boolean);
  return l?.length ? l : undefined;
}

// GET /api/kategorien?lat=..&lng=..&radius=50|alle&von=ISO&bis=ISO&land=AT&region=..&gratis=1&q=text&neu=7
// → { zahlen: { "schlager-volksmusik": 12, … } } – so viele Treffer hätte jedes Thema mit den übrigen Filtern
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const lat = Number(p.get("lat"));
  const lng = Number(p.get("lng"));
  const von = p.get("von");
  const bis = p.get("bis");
  if (!p.get("lat") || !p.get("lng") || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return Response.json({ fehler: "lat/lng fehlen" }, { status: 400 });
  }
  if (!von || !bis || Number.isNaN(Date.parse(von)) || Number.isNaN(Date.parse(bis))) {
    return Response.json({ fehler: "Datum ungültig" }, { status: 400 });
  }
  const r = p.get("radius");
  const radius = r === "alle" || !r ? null : Number(r);
  const neu = Number(p.get("neu"));
  try {
    const zahlen = await zaehleKategorien({
      lat,
      lng,
      radiusKm: radius != null && Number.isFinite(radius) && radius > 0 ? Math.min(radius, 2000) : null,
      von,
      bis,
      laender: liste(p.get("land")),
      regionen: liste(p.get("region")),
      nurGratis: p.get("gratis") === "1",
      suche: p.get("q")?.slice(0, 80),
      neuTage: Number.isFinite(neu) && neu > 0 ? neu : undefined,
    });
    return Response.json({ zahlen }, { headers: { "Cache-Control": "private, max-age=120" } });
  } catch (err) {
    console.error(err);
    return Response.json({ fehler: "Datenbank nicht erreichbar" }, { status: 503 });
  }
}
