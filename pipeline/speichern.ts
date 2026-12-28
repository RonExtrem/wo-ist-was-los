// Schreibt Roh-Events in die Datenbank: Ort ergänzen, Doppelte zusammenführen, Terminänderungen erkennen.
import type { RohEvent } from "./typen.ts";
import { db } from "./lib/db.ts";
import { ortSuchen, imSammelgebiet } from "./lib/geo.ts";
import { fingerabdruck, gleichesEvent, kategorienVereinenSql, ortsWoerter } from "./lib/doppelte.ts";
import { wienTag, wienTagesende } from "./lib/zeit.ts";
import { kategorienVerfeinern } from "../lib/kategorien.ts";

export interface SpeicherStatistik {
  neu: number;
  aktualisiert: number;
  zusammengefuehrt: number;
  terminGeaendert: number;
  ohneOrt: number;
  zuWeitWeg: number;
  vergangen: number;
}

export function leereStatistik(): SpeicherStatistik {
  return { neu: 0, aktualisiert: 0, zusammengefuehrt: 0, terminGeaendert: 0, ohneOrt: 0, zuWeitWeg: 0, vergangen: 0 };
}

async function ortErmitteln(e: RohEvent): Promise<{ lat: number; lng: number; region: string | null } | null> {
  if (e.lat != null && e.lng != null) return { lat: e.lat, lng: e.lng, region: e.region ?? (e.land === "SI" ? "Slowenien" : null) };
  const landName = { AT: "Österreich", SI: "Slowenien", IT: "Italien" }[e.land];
  // Erst genau (Adresse), dann Ortsname, zuletzt nur der Ort (letzter Teil, z. B. „Stadtpfarrkirche, Hermagor“ → „Hermagor“)
  const nurOrt = e.ortName.split(",").pop()?.trim();
  const adresseOhneStrasse = e.adresse?.split(",").slice(-2).join(",").trim();
  // „Ljubljana (Laibach)“ → für die Ortssuche nur „Ljubljana“
  const ohneKlammer = (v?: string) => v?.replace(/\s*\([^)]*\)/g, "").trim();
  const versuche = [e.adresse, `${e.ortName}, ${landName}`, adresseOhneStrasse, nurOrt ? `${nurOrt}, ${landName}` : undefined]
    .map(ohneKlammer)
    .filter((v, i, arr): v is string => !!v && arr.indexOf(v) === i);
  for (const anfrage of versuche) {
    const ort = await ortSuchen(anfrage);
    if (!ort) continue;
    if (e.erlaubteRegionen && !(ort.region && e.erlaubteRegionen.includes(ort.region))) continue;
    // Nominatim liefert für Slowenien keine Region → allgemeine Angabe statt leer
    return { lat: ort.lat, lng: ort.lng, region: e.region ?? ort.region ?? (e.land === "SI" ? "Slowenien" : null) };
  }
  return null;
}

export async function speichereEvents(
  events: RohEvent[],
  statistik: SpeicherStatistik,
  log: (t: string) => void
): Promise<void> {
  const pool = db();
  const jetzt = Date.now();

  // Wie oft kommt jede URL in diesem Lauf vor? (Nur Einzel-Termine eignen sich für die Terminänderungs-Erkennung)
  const urlAnzahl = new Map<string, number>();
  for (const e of events) urlAnzahl.set(e.url, (urlAnzahl.get(e.url) ?? 0) + 1);

  for (const e of events) {
    // Grobe Rubriken („Konzert & Bühne“, „Pop, Rock & Party“) → genaue Musikrichtung (gilt für alle Quellen und die KI)
    e.kategorien = kategorienVerfeinern(e.kategorien, `${e.titel} ${e.beschreibung ?? ""}`);
    // Ende vor (oder gleich) Beginn ergibt keinen Sinn – sonst verschwindet das Event am eigenen Tag aus den Listen
    if (e.ende && e.ende.getTime() <= e.beginn.getTime()) e.ende = undefined;
    // Ganztägig ohne Ende läuft bis zum Abend (sonst fehlt es ab Mitternacht in „Heute“)
    if (e.ganztaegig && !e.ende) e.ende = wienTagesende(e.beginn);
    const endeOderBeginn = (e.ende ?? e.beginn).getTime();
    if (endeOderBeginn < jetzt - 6 * 3600_000) {
      statistik.vergangen++;
      continue;
    }

    const ort = await ortErmitteln(e);
    if (!ort) {
      statistik.ohneOrt++;
      log(`  ohne Ort verworfen: ${e.titel} (${e.ortName})`);
      continue;
    }
    if (!imSammelgebiet(ort)) {
      statistik.zuWeitWeg++;
      continue;
    }

    const tag = wienTag(e.beginn);
    const fp = fingerabdruck(e.titel, tag, ort.lat, ort.lng);
    const punkt = `SRID=4326;POINT(${ort.lng} ${ort.lat})`;

    // 1) Gleiches Event schon da (Fingerabdruck oder gleiche URL am gleichen Tag)?
    // (gleiche URL zählt nur bei echten Detailseiten – auf Übersichtsseiten stehen viele Events mit derselben URL)
    let { rows } = await pool.query(
      `SELECT e.id FROM events e WHERE e.fingerabdruck = $1
       UNION
       SELECT e.id FROM events e JOIN event_links l ON l.event_id = e.id
        WHERE $4 AND l.url = $2 AND (e.beginn AT TIME ZONE 'Europe/Vienna')::date = $3::date
       LIMIT 1`,
      [fp, e.url, tag, e.urlIstDetail === true]
    );
    let eventId: string | null = rows[0]?.id ?? null;
    let art: "aktualisiert" | "zusammengefuehrt" | "neu" | "termin" = "aktualisiert";

    // 2) Terminänderung: URL kennt genau ein künftiges Event mit anderem Datum
    if (!eventId && e.urlIstDetail === true && urlAnzahl.get(e.url) === 1) {
      ({ rows } = await pool.query(
        `SELECT e.id, e.beginn, e.ende FROM events e JOIN event_links l ON l.event_id = e.id
          WHERE l.url = $1 AND l.quelle_id = $2 AND e.beginn > now() AND e.status <> 'verschwunden'`,
        [e.url, e.quelleId]
      ));
      if (rows.length === 1) {
        eventId = rows[0].id;
        art = "termin";
        await pool.query(
          `INSERT INTO event_aenderungen (event_id, art, alt, neu) VALUES ($1, 'termin', $2, $3)`,
          [eventId, JSON.stringify({ beginn: rows[0].beginn, ende: rows[0].ende }), JSON.stringify({ beginn: e.beginn, ende: e.ende ?? null })]
        );
        // Neuer Termin → Erinnerungen für den neuen Tag wieder schicken (die alten galten dem alten Datum)
        await pool.query("DELETE FROM erinnerungen WHERE event_id = $1", [eventId]);
      }
    }

    // 3) Dasselbe Event aus einer anderen Quelle? (selber Tag oder < 12 h auseinander; Ort/Titel siehe gleichesEvent)
    //    Aus derselben Quelle nur bei Übersichtsseiten am selben Tag (KI formuliert Titel manchmal neu) –
    //    sonst würden Folgetermine einer Serie (Fr/Sa/So) zu einem Termin verschmolzen.
    if (!eventId) {
      ({ rows } = await pool.query(
        `SELECT e.id, e.titel, e.ort_name, ST_Distance(e.geo, $2::geography) AS meter,
                (e.beginn AT TIME ZONE 'Europe/Vienna')::date = $4::date AS gleicher_tag,
                abs(extract(epoch FROM e.beginn - $1::timestamptz)) <= 43200 AS nah,
                EXISTS (SELECT 1 FROM event_links l WHERE l.event_id = e.id AND l.quelle_id = $3) AS gleiche_quelle
           FROM events e
          WHERE e.beginn BETWEEN $1::timestamptz - interval '1 day' AND $1::timestamptz + interval '1 day'
            AND ST_DWithin(e.geo, $2::geography, 8000)`,
        [e.beginn, punkt, e.quelleId, tag]
      ));
      const treffer = rows
        .filter((r) => (r.gleiche_quelle ? e.urlIstDetail !== true && r.gleicher_tag : r.gleicher_tag || r.nah))
        .map((r) => ({
          id: r.id as string,
          wert:
            gleichesEvent(r.titel, e.titel, Number(r.meter), r.gleiche_quelle, ortsWoerter(r.ort_name, e.ortName)) +
            (r.gleicher_tag ? 0.01 : 0),
        }))
        .filter((r) => r.wert > 0.01)
        .sort((a, b) => b.wert - a.wert)[0];
      if (treffer) {
        eventId = treffer.id;
        art = "zusammengefuehrt";
      }
    }

    if (eventId) {
      // Vorhandenes Event auffrischen. Bei Zusammenführung nur Lücken füllen, nicht überschreiben.
      if (art === "zusammengefuehrt") {
        await pool.query(
          `UPDATE events SET zuletzt_gesehen = now(),
             kurzbeschreibung = coalesce(kurzbeschreibung, $2),
             preis_text = coalesce(preis_text, $3),
             bild_url = coalesce(bild_url, $4),
             kategorien = ${kategorienVereinenSql("kategorien", "$5::text[]")},
             status = CASE WHEN status = 'verschwunden' THEN 'aktiv' ELSE status END
           WHERE id = $1`,
          [eventId, e.beschreibung ?? null, e.preisText ?? null, e.bildUrl ?? null, e.kategorien]
        );
        statistik.zusammengefuehrt++;
      } else {
        await pool.query(
          `UPDATE events SET titel = $2, kurzbeschreibung = coalesce($3, kurzbeschreibung), beginn = $4, ende = $5,
             ganztaegig = $6, ort_name = $7, adresse = $8, geo = $9::geography, region = coalesce($10, region),
             kategorien = $11, preis_text = $12, gratis = $13, bild_url = coalesce($14, bild_url),
             freiluft = $15, sicherheit = $16, aktualisiert = now(), zuletzt_gesehen = now(),
             status = CASE WHEN $17 THEN 'geaendert' WHEN status = 'verschwunden' THEN 'aktiv' ELSE status END,
             fingerabdruck = CASE WHEN $17 THEN $18 ELSE fingerabdruck END
           WHERE id = $1`,
          [
            eventId, e.titel, e.beschreibung ?? null, e.beginn, e.ende ?? null, e.ganztaegig, e.ortName,
            e.adresse ?? null, punkt, ort.region, e.kategorien, e.preisText ?? null, e.gratis ?? null,
            e.bildUrl ?? null, e.freiluft ?? null, e.sicherheit, art === "termin", fp,
          ]
        );
        if (art === "termin") {
          statistik.terminGeaendert++;
          log(`  Termin geändert: ${e.titel} → ${tag}`);
        } else statistik.aktualisiert++;
      }
    } else {
      ({ rows } = await pool.query(
        `INSERT INTO events (titel, kurzbeschreibung, originalsprache, beginn, ende, ganztaegig, ort_name, adresse, geo,
            land, region, kategorien, preis_text, gratis, bild_url, freiluft, sicherheit, fingerabdruck)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::geography,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         ON CONFLICT (fingerabdruck) DO UPDATE SET zuletzt_gesehen = now()
         RETURNING id`,
        [
          e.titel, e.beschreibung ?? null, e.originalsprache ?? "de", e.beginn, e.ende ?? null, e.ganztaegig,
          e.ortName, e.adresse ?? null, punkt, e.land, ort.region, e.kategorien, e.preisText ?? null,
          e.gratis ?? null, e.bildUrl ?? null, e.freiluft ?? null, e.sicherheit, fp,
        ]
      ));
      eventId = rows[0].id;
      statistik.neu++;
    }

    await pool.query(
      `INSERT INTO event_links (event_id, quelle_id, url) VALUES ($1, $2, $3) ON CONFLICT (event_id, url) DO NOTHING`,
      [eventId, e.quelleId, e.url]
    );
  }
}

/**
 * Events, die eine erfolgreich gelaufene Quelle zwei Läufe hintereinander nicht mehr geliefert hat,
 * werden als „verschwunden“ markiert (mögliche Absage). Nur innerhalb des Zeitraums, den die Quelle abdeckt.
 */
export async function verschwundeneMarkieren(
  quelleId: string,
  horizontTage: number,
  laufStart: Date
): Promise<number> {
  const { rows } = await db().query(
    `WITH weg AS (
       SELECT e.id FROM events e
        WHERE e.status IN ('aktiv', 'geaendert')
          AND e.von_nutzer = false
          AND e.beginn > now() AND e.beginn < now() + make_interval(days => $2)
          AND e.zuletzt_gesehen < $3::timestamptz - interval '30 hours'
          AND EXISTS (SELECT 1 FROM event_links l WHERE l.event_id = e.id AND l.quelle_id = $1)
          AND NOT EXISTS (SELECT 1 FROM event_links l WHERE l.event_id = e.id AND l.quelle_id IS DISTINCT FROM $1)
     ), upd AS (
       UPDATE events SET status = 'verschwunden', aktualisiert = now() WHERE id IN (SELECT id FROM weg) RETURNING id
     )
     INSERT INTO event_aenderungen (event_id, art) SELECT id, 'verschwunden' FROM upd RETURNING event_id`,
    [quelleId, horizontTage, laufStart]
  );
  return rows.length;
}
