// Nächtlicher Lauf des Event-Sammlers.
// Lokal:  node --env-file=.env.local pipeline/lauf.ts [--quelle=meinbezirk] [--trocken]
import type { Quelle, RohEvent } from "./typen.ts";
import { holeText } from "./lib/http.ts";
import { db, dbSchliessen } from "./lib/db.ts";
import { speichereEvents, verschwundeneMarkieren, leereStatistik } from "./speichern.ts";
import { kaerntnerMessen } from "./quellen/kaerntner-messen.ts";
import { BUNDESLAENDER, meinbezirkQuelle } from "./quellen/meinbezirk.ts";
import { KI_SEITEN, kiQuelle } from "./quellen/ki-seiten.ts";
import { GEMEINDEN, gemeindeQuelle } from "./quellen/gemeinde-kalender.ts";
import { kranjskaGora } from "./quellen/kranjska-gora.ts";
import { suedtirol } from "./quellen/suedtirol.ts";
import { dolomiti } from "./quellen/dolomiti.ts";
import { wohinVorarlberg } from "./quellen/wohin-vol.ts";
import { akSportboerse } from "./quellen/ak-sportboerse.ts";
import { visitVillach } from "./quellen/visitvillach.ts";
import { spittalRathausjournal } from "./quellen/spittal-rathausjournal.ts";
import { festivalAlarm } from "./quellen/festival-alarm.ts";
import { edmOesterreich } from "./quellen/edm-oesterreich.ts";
import { grazTourismus } from "./quellen/graz-tourismus.ts";
import { TOURISMUS_SEITEN, tourismusQuelle } from "./quellen/tourismus-jsonld.ts";
import { napovednik } from "./quellen/napovednik.ts";
import { GROSSVERANSTALTUNGEN } from "./quellen/grossveranstaltungen.ts";
import { aufraeumen } from "./aufraeumen.ts";

// Reihenfolge = Wichtigkeit: Kärnten und Grenzgebiete zuerst, dann die anderen Bundesländer
const [meinbezirkKaernten, ...meinbezirkRest] = BUNDESLAENDER.map(meinbezirkQuelle);
const ALLE_QUELLEN: Quelle[] = [
  kaerntnerMessen,
  akSportboerse,
  meinbezirkKaernten,
  visitVillach,
  spittalRathausjournal,
  ...GEMEINDEN.map(gemeindeQuelle),
  kranjskaGora,
  suedtirol,
  dolomiti,
  ...KI_SEITEN.map(kiQuelle),
  // Große jährliche Veranstaltungen von ihrer offiziellen Seite (Opernball, Hahnenkamm, Frequency, Bike Week …)
  ...GROSSVERANSTALTUNGEN.map((s) => ({ ...kiQuelle(s), leerOk: true })), // ohne neuen Termin kommt nichts – normal
  // Große Konzerte & Festivals in ganz Österreich (+ Slowenien/Italien)
  festivalAlarm,
  edmOesterreich,
  grazTourismus,
  ...meinbezirkRest,
  wohinVorarlberg,
  // Tourismus-Kalender der anderen Bundesländer (Steiermark, Salzburg, Osttirol) – am Schluss, weil sie viele Seiten haben
  ...TOURISMUS_SEITEN.map(tourismusQuelle),
  // Ganz Slowenien (napovednik.com) – Österreich hat Vorrang, darum zuletzt
  napovednik,
];
// Diese Quellen lassen die GitHub-Rechner (Rechenzentrum in den USA) seit Dez. 2026 nicht herein („HTTP 503“/„fetch failed“) –
// sie werden wöchentlich von Michis PC aus gesammelt (Aufgabenplanung So 20:00 → pipeline/daheim-sammeln.cmd)
const NUR_DAHEIM = new Set(["steiermark-tourismus", "ki-turismofvg"]);
// Zeitgrenze: danach keine neue Quelle mehr anfangen (der Lauf soll sauber enden, bevor GitHub ihn abbricht)
const MAX_MINUTEN = Number(process.env.MAX_MINUTEN ?? 320);

const args = process.argv.slice(2);
const nurQuelle = args.find((a) => a.startsWith("--quelle="))?.split("=")[1];
const trocken = args.includes("--trocken");

function log(t: string) {
  console.log(t);
}

interface QuellenBericht {
  quelle: string;
  gefunden: number;
  fehler?: string;
  hinweise: string[];
  statistik?: ReturnType<typeof leereStatistik>;
  verschwunden?: number;
  sekunden: number;
}

async function main() {
  const laufStart = new Date();
  // --quelle=gemeinde-* → alle Quellen, deren Kennung so beginnt
  const passt = (id: string) =>
    !nurQuelle ||
    (nurQuelle === "daheim" ? NUR_DAHEIM.has(id) : nurQuelle.endsWith("*") ? id.startsWith(nurQuelle.slice(0, -1)) : id === nurQuelle);
  const aufGithub = process.env.GITHUB_ACTIONS === "true";
  const quellen = ALLE_QUELLEN.filter((q) => passt(q.id) && !(aufGithub && NUR_DAHEIM.has(q.id)));
  if (!quellen.length) throw new Error(`Unbekannte Quelle: ${nurQuelle}`);
  if (aufGithub && !nurQuelle) log(`Nur von daheim gesammelt, hier ausgelassen: ${[...NUR_DAHEIM].join(", ")}`);
  log(`Event-Sammler startet (${quellen.map((q) => q.id).join(", ")})${trocken ? " – TROCKENLAUF, nichts wird gespeichert" : ""}`);

  const pool = db();
  const schonHeute = new Set<string>();
  // Ersatz-Termin: Wenn heute (seit Mitternacht Wiener Zeit) schon fertig gesammelt wurde, nichts doppelt tun.
  // Kalendertag statt „letzte 18 Stunden“: sonst würde ein verspäteter Lauf um 10 Uhr den pünktlichen der nächsten Nacht verhindern.
  // Läuft gerade einer, wartet GitHub (concurrency) und dieser hier sieht danach den fertigen Lauf.
  if (args.includes("--nur-falls-noetig") && !nurQuelle) {
    const { rows } = await pool.query(
      // Teil-Läufe (nur einzelne Quellen, z. B. zum Testen) zählen nicht
      `SELECT 1 FROM sammler_laeufe WHERE beendet IS NOT NULL
         AND gestartet >= (date_trunc('day', now() AT TIME ZONE 'Europe/Vienna') AT TIME ZONE 'Europe/Vienna')
         AND NOT coalesce((bericht->>'teil')::boolean, false) LIMIT 1`,
    );
    if (rows.length) {
      log("Heute wurde schon gesammelt – Ersatz-Lauf nicht nötig.");
      await dbSchliessen();
      return;
    }
    // Der Nachtlauf wurde abgebrochen (29.11.2026: GitHub nach 1 h 45 ohne Grund)? Dann dort weitermachen,
    // statt alles von vorne zu holen: Quellen, die heute schon fertig wurden, auslassen.
    const { rows: fertig } = await pool.query(
      `SELECT id FROM quellen
        WHERE letzter_lauf >= (date_trunc('day', now() AT TIME ZONE 'Europe/Vienna') AT TIME ZONE 'Europe/Vienna')`,
    );
    for (const r of fertig) schonHeute.add(r.id as string);
    if (schonHeute.size) log(`Abgebrochener Lauf von heute: ${schonHeute.size} Quellen sind schon fertig und werden ausgelassen.`);
  }
  let laufId: number | null = null;
  if (!trocken) {
    const { rows } = await pool.query("INSERT INTO sammler_laeufe (gestartet) VALUES ($1) RETURNING id", [laufStart]);
    laufId = rows[0].id;
  }

  const berichte: QuellenBericht[] = [];
  for (const q of quellen) {
    if (schonHeute.has(q.id)) continue;
    if (Date.now() - laufStart.getTime() > MAX_MINUTEN * 60_000) {
      log(`
⏱ Zeitgrenze von ${MAX_MINUTEN} Minuten erreicht – ${q.name} und folgende kommen beim nächsten Lauf dran.`);
      break;
    }
    const t0 = Date.now();
    log(`\n▶ ${q.name}`);
    if (!trocken) {
      await pool.query(
        `INSERT INTO quellen (id, name, url, art, land) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, url = EXCLUDED.url, art = EXCLUDED.art, land = EXCLUDED.land`,
        [q.id, q.name, q.url, q.art, q.land]
      );
    }
    const bekannteUrls = new Set<string>();
    const bericht: QuellenBericht = { quelle: q.id, gefunden: 0, hinweise: [], sekunden: 0 };
    let events: RohEvent[] = [];
    try {
      const erg = await q.holen({ holeText: (u) => holeText(u), log, bekannteUrls, trocken });
      events = erg.events;
      bericht.gefunden = events.length;
      bericht.hinweise = erg.hinweise;
      log(`  ${events.length} Termine ausgelesen`);
      erg.hinweise.slice(0, 10).forEach((h) => log(`  Hinweis: ${h}`));

      if (trocken) {
        for (const e of events.slice(0, Number(process.env.TROCKEN_ZEILEN ?? 15))) {
          log(`   · ${e.beginn.toISOString().slice(0, 16)} | ${e.titel} | ${e.ortName} | ${e.kategorien.join(",")}`);
        }
      } else {
        const st = leereStatistik();
        await speichereEvents(events, st, log);
        bericht.statistik = st;
        // Nur nach einem gesunden Abruf als „verschwunden“ markieren. Liefert die Quelle nichts oder viel weniger
        // als sonst (gesperrt, Seite umgebaut, Listenseiten fehlgeschlagen), sonst stünde alles als „abgesagt“ da.
        const { rows: vorher } = await pool.query("SELECT durchschnitt FROM quellen WHERE id = $1", [q.id]);
        const schnittVorher = vorher[0]?.durchschnitt == null ? null : Number(vorher[0].durchschnitt);
        const listenFehler = erg.hinweise.some((h) => h.startsWith("Liste "));
        const zuWenig = events.length === 0 || (schnittVorher != null && schnittVorher >= 5 && events.length < schnittVorher * 0.4);
        if (listenFehler || zuWenig) {
          bericht.verschwunden = 0;
          log("  Abruf unvollständig – diesmal nichts als verschwunden markiert");
        } else {
          bericht.verschwunden = await verschwundeneMarkieren(q.id, q.horizontTage, laufStart);
        }
        log(`  gespeichert: ${JSON.stringify(st)}, verschwunden: ${bericht.verschwunden}`);
      }
    } catch (err) {
      bericht.fehler = (err as Error).message;
      log(`  FEHLER: ${bericht.fehler}`);
      // Wo genau? (erste Zeilen der Spur, hilft beim Reparieren)
      (err as Error).stack?.split("\n").slice(1, 4).forEach((z) => log(`    ${z.trim()}`));
    }
    bericht.sekunden = Math.round((Date.now() - t0) / 1000);
    berichte.push(bericht);

    if (!trocken) {
      // Gesundheit der Quelle: deutlich weniger als sonst → „schlechte Nacht“
      const { rows } = await pool.query("SELECT durchschnitt FROM quellen WHERE id = $1", [q.id]);
      const schnitt = rows[0]?.durchschnitt == null ? null : Number(rows[0].durchschnitt);
      const kontingent = /Höchstzahl|GEMINI_API_KEY fehlt/.test(bericht.fehler ?? "");
      const schlecht =
        !kontingent &&
        (!!bericht.fehler ||
          (bericht.gefunden === 0 && !q.leerOk) ||
          (schnitt != null && schnitt >= 5 && bericht.gefunden < schnitt * 0.4));
      const neuerSchnitt = bericht.fehler ? schnitt : schnitt == null ? bericht.gefunden : schnitt * 0.7 + bericht.gefunden * 0.3;
      await pool.query(
        `UPDATE quellen SET letzter_lauf = now(), gefunden_letzter_lauf = $2, durchschnitt = $3,
           schlechte_naechte = CASE WHEN $4 THEN schlechte_naechte + 1 ELSE 0 END, letzter_fehler = $5
         WHERE id = $1`,
        [q.id, bericht.gefunden, neuerSchnitt, schlecht, bericht.fehler ?? null]
      );
    }
  }

  // Nach einem vollen Lauf: übersehene Doppelte zusammenführen, Vergangenes löschen
  if (!nurQuelle) {
    try {
      await aufraeumen(trocken, log);
    } catch (err) {
      log(`  Aufräumen fehlgeschlagen: ${(err as Error).message}`);
    }
  }

  if (!trocken && laufId != null) {
    const { rows: warnungen } = await pool.query("SELECT id, name, schlechte_naechte FROM quellen WHERE schlechte_naechte >= 2 AND aktiv");
    await pool.query("UPDATE sammler_laeufe SET beendet = now(), bericht = $2 WHERE id = $1", [
      laufId,
      JSON.stringify({ quellen: berichte, warnungen, teil: !!nurQuelle }),
    ]);
    if (warnungen.length) log(`\n⚠ Quellen mit Problemen: ${warnungen.map((w) => w.name).join(", ")}`);
    const { rows } = await pool.query("SELECT count(*)::int n FROM events WHERE coalesce(ende, beginn) >= now() AND status <> 'verschwunden'");
    log(`\nFertig. Kommende Events in der Datenbank: ${rows[0].n}`);
  }
  await dbSchliessen();
  if (berichte.every((b) => b.fehler)) process.exitCode = 1;
}

main().catch(async (err) => {
  console.error(err);
  await dbSchliessen();
  process.exit(1);
});
