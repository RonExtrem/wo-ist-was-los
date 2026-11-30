import { sql } from "@/lib/db";
import { geraetAusAnfrage, nichtErlaubt } from "@/lib/geraet-server";
import { ladeEventsNachIds } from "@/lib/events-server";
import { tageSaeubern } from "@/lib/erinnerung-zeiten";

// Gemerkte Events dieses Handys
export async function GET(req: Request) {
  const geraet = await geraetAusAnfrage(req);
  if (!geraet) return nichtErlaubt();
  const rows = (await sql().query("SELECT event_id, erinnern, erinnerung_tage FROM favoriten WHERE geraet_id = $1", [geraet])) as {
    event_id: string;
    erinnern: boolean;
    erinnerung_tage: number[] | null;
  }[];
  const ids = rows.map((r) => r.event_id);
  const ohneErinnerung = rows.filter((r) => !r.erinnern).map((r) => r.event_id);
  // Eigene Erinnerungszeiten (nur wo nicht der Standard gilt)
  const tage = Object.fromEntries(rows.filter((r) => r.erinnerung_tage?.length).map((r) => [r.event_id, r.erinnerung_tage]));
  const events = await ladeEventsNachIds(ids);
  return Response.json({ ids, ohneErinnerung, tage, events });
}

export async function POST(req: Request) {
  const geraet = await geraetAusAnfrage(req);
  if (!geraet) return nichtErlaubt();
  const { eventId, erinnern, tage } = (await req.json().catch(() => ({}))) as { eventId?: string; erinnern?: boolean; tage?: unknown };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return Response.json({ fehler: "eventId fehlt" }, { status: 400 });
  await sql().query(
    `INSERT INTO favoriten (geraet_id, event_id, erinnern, erinnerung_tage) VALUES ($1, $2, $3, $4)
     ON CONFLICT (geraet_id, event_id) DO UPDATE SET erinnern = EXCLUDED.erinnern, erinnerung_tage = EXCLUDED.erinnerung_tage`,
    [geraet, eventId, erinnern !== false, tageSaeubern(tage)]
  );
  return Response.json({ ok: true });
}

// Erinnerung für eine gemerkte Veranstaltung an- oder ausschalten – optional mit eigenen Zeiten (tage: [7, 1, 0]; null = Standard)
export async function PATCH(req: Request) {
  const geraet = await geraetAusAnfrage(req);
  if (!geraet) return nichtErlaubt();
  const { eventId, erinnern, tage } = (await req.json().catch(() => ({}))) as { eventId?: string; erinnern?: boolean; tage?: unknown };
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId) || typeof erinnern !== "boolean") {
    return Response.json({ fehler: "eventId/erinnern fehlt" }, { status: 400 });
  }
  if (tage === undefined) {
    await sql().query("UPDATE favoriten SET erinnern = $3 WHERE geraet_id = $1 AND event_id = $2", [geraet, eventId, erinnern]);
  } else {
    await sql().query("UPDATE favoriten SET erinnern = $3, erinnerung_tage = $4 WHERE geraet_id = $1 AND event_id = $2", [
      geraet,
      eventId,
      erinnern,
      tageSaeubern(tage),
    ]);
  }
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const geraet = await geraetAusAnfrage(req);
  if (!geraet) return nichtErlaubt();
  const eventId = new URL(req.url).searchParams.get("eventId");
  if (!eventId) return Response.json({ fehler: "eventId fehlt" }, { status: 400 });
  await sql().query("DELETE FROM favoriten WHERE geraet_id = $1 AND event_id = $2", [geraet, eventId]);
  return Response.json({ ok: true });
}
