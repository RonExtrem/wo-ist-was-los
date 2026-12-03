// KI-Assistent der Suche (Michi: „Wo findet Electronic Music statt?“, „Was kannst du mir über den Adventmarkt sagen?“).
// 1. Die KI macht aus der Frage eine Suche (Suchwort, Themen, Datum, Ort).
// 2. Wir suchen in UNSEREN Veranstaltungen.
// 3. Die KI antwortet kurz – nur mit dem, was in der Liste steht (keine erfundenen Termine; Websuche gibt es gratis nicht).
import { geraetAusAnfrage, nichtErlaubt } from "@/lib/geraet-server";
import { kiBereit, kiJson } from "@/lib/ki-server";
import { ladeEvents } from "@/lib/events-server";
import { ortFinden } from "@/lib/ort-server";
import { KATEGORIEN } from "@/lib/kategorien";
import { nachErstemTag, wannKurz, wienTag } from "@/lib/datum";
import { sql } from "@/lib/db";
import type { EventKurz } from "@/lib/event-typ";

export const maxDuration = 60;

/** Fragen pro Handy und Tag (Schutz vor Missbrauch, Gratis-Kontingent) */
const PRO_TAG = 60;
const TAG_MUSTER = /^\d{4}-\d{2}-\d{2}$/;
const KAT_IDS = KATEGORIEN.map((k) => k.id);
/** Umkreise wie im Fenster „Deine Suche“ (ohne „Nur im Ort“) */
const UMKREISE_KM = [10, 25, 50, 75, 100, 150];

interface Deutung {
  suchwort: string;
  kategorien: string[];
  datum_von: string;
  datum_bis: string;
  ort: string;
  umkreis_km: number;
  nur_gratis: boolean;
}

const DEUTUNG_SCHEMA = {
  type: "OBJECT",
  properties: {
    suchwort: {
      type: "STRING",
      description:
        "Ein konkretes Wort, das im Titel stehen muss (z. B. „Adventmarkt“, „Krampus“, „Kirchtag“, ein Künstler- oder Festname). Leer, wenn nur ein Thema gemeint ist (z. B. „Electronic Music“ → leer, dafür Kategorie).",
    },
    kategorien: { type: "ARRAY", items: { type: "STRING", enum: KAT_IDS }, description: "Passende Themen, leer = alle" },
    datum_von: { type: "STRING", description: "YYYY-MM-DD oder leer" },
    datum_bis: { type: "STRING", description: "YYYY-MM-DD oder leer" },
    ort: { type: "STRING", description: "Ort/Gegend, nur wenn ausdrücklich genannt (z. B. „Salzburg“, „Villach“), sonst leer" },
    umkreis_km: { type: "NUMBER", description: "Umkreis in km, 0 = Standard" },
    nur_gratis: { type: "BOOLEAN" },
  },
  required: ["suchwort", "kategorien", "datum_von", "datum_bis", "ort", "umkreis_km", "nur_gratis"],
};

const ANTWORT_SCHEMA = {
  type: "OBJECT",
  properties: {
    antwort: { type: "STRING", description: "1–4 kurze Sätze auf Deutsch, du-Form" },
    ids: { type: "ARRAY", items: { type: "STRING" }, description: "IDs der genannten/passendsten Veranstaltungen (höchstens 6), in sinnvoller Reihenfolge" },
  },
  required: ["antwort", "ids"],
};

function plusTage(tag: string, n: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Mitternacht Wiener Zeit eines Tages als Date (Winter +1, Sommer +2 – über die Zeitzone ermittelt) */
function wienMitternacht(tag: string): Date {
  const probe = new Date(`${tag}T12:00:00Z`);
  const wienStunde = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", hour: "2-digit", hourCycle: "h23" }).format(probe));
  // 12:00 UTC ist in Wien 13 Uhr (Winter) bzw. 14 Uhr (Sommer) → so viele Stunden vor 0:00 UTC beginnt der Wiener Tag
  return new Date(Date.parse(`${tag}T00:00:00Z`) - (wienStunde - 12) * 3600_000);
}

export async function POST(req: Request) {
  const geraet = await geraetAusAnfrage(req);
  if (!geraet) return nichtErlaubt();
  if (!kiBereit()) return Response.json({ fehler: "Die KI ist auf dem Server noch nicht eingerichtet." }, { status: 503 });

  const db = sql();
  const zaehler = (await db.query(
    "SELECT count(*)::int AS n FROM ki_aufrufe WHERE geraet_id = $1 AND zweck = 'assistent' AND zeitpunkt > now() - interval '1 day'",
    [geraet]
  )) as { n: number }[];
  if (zaehler[0].n >= PRO_TAG) return Response.json({ fehler: "Für heute hat die KI genug gearbeitet – morgen geht's weiter. Die normale Suche geht natürlich immer." }, { status: 429 });

  const e = (await req.json().catch(() => ({}))) as { frage?: string; lat?: number; lng?: number; ort?: string };
  const frage = (e.frage ?? "").trim().slice(0, 300);
  const lat = Number(e.lat);
  const lng = Number(e.lng);
  if (frage.length < 3 || !Number.isFinite(lat) || !Number.isFinite(lng)) return Response.json({ fehler: "Frage fehlt" }, { status: 400 });
  const startName = (e.ort ?? "").slice(0, 80) || "dem Startpunkt";
  await db.query("INSERT INTO ki_aufrufe (geraet_id, zweck) VALUES ($1, 'assistent')", [geraet]);

  const jetzt = new Date();
  const heute = wienTag(jetzt);
  const wochentag = new Intl.DateTimeFormat("de-AT", { weekday: "long", timeZone: "Europe/Vienna" }).format(jetzt);

  try {
    // ── 1. Frage → Suche ──
    const d = await kiJson<Deutung>(
      `Du hilfst in der App „Wo is wos los?“ (Veranstaltungen in Österreich, Slowenien und Norditalien) beim Suchen.
Heute ist ${wochentag}, ${heute}. Gesucht wird ab: ${startName}.
Mach aus der Frage eine Suche. Themen (id: Name): ${KATEGORIEN.map((k) => `${k.id}: ${k.name}`).join("; ")}.
- „am Wochenende“ = kommender Samstag und Sonntag (heute ist ${wochentag}); „heute“, „morgen“, Wochentage und Feiertage in echte Daten umrechnen.
- Ohne Zeitangabe: datum_von und datum_bis leer lassen.
- Ort nur, wenn ausdrücklich ein Ort genannt ist. „in der Nähe“/„bei mir“ = leer.
Frage: „${frage}“`,
      DEUTUNG_SCHEMA,
      25_000
    );

    const kategorien = (d.kategorien ?? []).filter((k) => (KAT_IDS as readonly string[]).includes(k));
    const suchwort = (d.suchwort ?? "").trim().slice(0, 60);
    // Datum prüfen: schon begonnener Zeitraum („dieses Wochenende“ am Sonntag) ab heute, nur „bis …“ = ab heute,
    // ganz vorbei = ohne Datum, höchstens ein Jahr voraus (so weit sammelt die App)
    const tag = (t: unknown) => (typeof t === "string" && TAG_MUSTER.test(t) ? t : "");
    let von = tag(d.datum_von);
    let bis = tag(d.datum_bis);
    if (bis && bis < heute) von = bis = "";
    if (bis && !von) von = heute;
    if (von && von < heute) von = heute;
    if (von > plusTage(heute, 366)) von = bis = "";
    if (von && (!bis || bis < von)) bis = von;
    const ortName = (d.ort ?? "").trim().slice(0, 80);
    const ort = ortName ? await ortFinden(ortName).catch(() => null) : null;
    const mitte = ort ? { lat: ort.lat, lng: ort.lng } : { lat, lng };
    // Auf die Umkreise der App runden (sonst ist im Fenster „Deine Suche“ kein Knopf markiert)
    const gewuenscht = d.umkreis_km > 0 ? d.umkreis_km : ort ? 25 : 50;
    let umkreis = UMKREISE_KM.find((u) => u >= gewuenscht) ?? 150;

    const zeitraum = {
      von: (von ? new Date(Math.max(wienMitternacht(von).getTime(), jetzt.getTime())) : jetzt).toISOString(),
      // Eine Sekunde vor Mitternacht: ganztägige Termine des Folgetags (Beginn genau 0:00) gehören nicht dazu
      bis: (bis ? new Date(wienMitternacht(plusTage(bis, 1)).getTime() - 1000) : new Date(jetzt.getTime() + (suchwort ? 366 : 60) * 86_400_000)).toISOString(),
    };
    const suchen = (mitKat: boolean, km: number | null) =>
      ladeEvents({
        ...mitte,
        radiusKm: km,
        ...zeitraum,
        kategorien: mitKat && kategorien.length ? kategorien : undefined,
        nurGratis: !!d.nur_gratis,
        suche: suchwort || undefined,
        // Großzügig laden: nach Beginn sortiert stünden sonst ganzjährige Führungen vorne und
        // verdrängten, was am gefragten Tag wirklich los ist (unten neu sortiert)
        max: 150,
        sortierung: "datum",
      }).then((l) => l.sort(nachErstemTag(von || heute)));
    // Nichts gefunden → schrittweise lockern (erst Themen weg, dann weiter weg)
    let events: EventKurz[] = await suchen(true, umkreis);
    let gelockert = "";
    if (!events.length && suchwort && kategorien.length) {
      events = await suchen(false, umkreis);
      if (events.length) gelockert = "ohne Themen";
    }
    if (!events.length && umkreis < 150) {
      umkreis = 150;
      events = await suchen(!suchwort, umkreis);
      if (events.length) gelockert = "bis 150 km";
    }

    // ── 2. Antwort nur aus der Liste ──
    const zeilen = events
      .slice(0, 30)
      .map(
        (x) =>
          // Schon vorher Begonnenes als „läuft bis …“ – sonst nennt die KI „am 1. Jänner“ bei einer Frage nach dem Mai
          `${x.id} | ${x.titel} | ${wannKurz(x, von || heute, jetzt)} | ${x.ortName}${x.entfernungKm != null ? ` (${Math.round(x.entfernungKm)} km)` : ""}${
            x.gratis ? " | gratis" : ""
          }${x.kurzbeschreibung ? ` | ${x.kurzbeschreibung.replace(/\s+/g, " ").slice(0, 160)}` : ""}`
      )
      .join("\n");
    const a = await kiJson<{ antwort: string; ids: string[] }>(
      `Du bist der freundliche Assistent der App „Wo is wos los?“ (für einen älteren Herrn aus Kärnten). Heute ist ${wochentag}, ${heute}.
Frage: „${frage}“
${ort ? `Gesucht rund um ${ortName}.` : `Gesucht rund um ${startName}.`}${gelockert ? ` (Suche erweitert: ${gelockert})` : ""}
Gefundene Veranstaltungen (id | Titel | Wann | Wo | Infos):
${zeilen || "(keine)"}

Regeln:
- Antworte in 1–4 kurzen, klaren Sätzen auf Deutsch (du-Form, herzlich, ohne Fachwörter).
- Verwende NUR die Liste oben. Nichts erfinden, nichts aus eigenem Wissen ergänzen (keine Preise, Zeiten oder Orte, die nicht dastehen).
- Nenne die passendsten (höchstens 5) mit Tag und Ort. Gib ihre ids in „ids“ an.
- Ist die Liste leer oder passt nichts, sag das ehrlich und schlag vor, „Bei Google suchen“ anzutippen.`,
      ANTWORT_SCHEMA,
      30_000
    );
    const nachId = new Map(events.map((x) => [x.id, x]));
    const gewaehlt = (a.ids ?? []).map((id) => nachId.get(id)).filter((x): x is EventKurz => !!x).slice(0, 6);

    // So kann die App die Suche als Liste übernehmen
    const uebernahme: Record<string, string | null> = {
      q: suchwort || null,
      in: suchwort ? "auswahl" : null,
      kat: kategorien.length && !(gelockert === "ohne Themen") ? kategorien.join(",") : null,
      gratis: d.nur_gratis ? "1" : null,
      radius: String(umkreis),
      region: null,
      land: null,
      ...(von ? { zeit: "datum", datum: von, bisdatum: bis && bis > von ? bis : null } : { zeit: suchwort ? "jahr" : "monat", datum: null, bisdatum: null }),
    };
    return Response.json({
      antwort: (a.antwort ?? "").slice(0, 900),
      events: gewaehlt.length ? gewaehlt : events.slice(0, 4),
      anzahl: events.length,
      uebernahme,
      ort: ort ? { name: ortName, lat: ort.lat, lng: ort.lng } : null,
    });
  } catch (err) {
    console.error(err);
    return Response.json({ fehler: "Die KI ist gerade überlastet – bitte gleich nochmal probieren." }, { status: 503 });
  }
}
