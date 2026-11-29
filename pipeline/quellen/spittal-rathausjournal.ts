// Spittal an der Drau (Papas Heimatstadt): Die Stadt hat keinen lesbaren Online-Kalender (Tourismus = Deskline,
// private Schnittstelle). Aber jeden Monat erscheint das „Rathausjournal“ als PDF mit einem Abschnitt „Veranstaltungen“
// (ca. Mitte des Monats bis Mitte des nächsten). Die KI (Gemini) liest das neueste PDF direkt.
// robots.txt sperrt nur /typo3. Unverändertes PDF → Ergebnis aus ki_cache, kein neuer KI-Aufruf.
import { createHash } from "node:crypto";
import type { Quelle } from "../typen.ts";
import { holeDatei } from "../lib/http.ts";
import { kiJson, kiVerfuegbar } from "../lib/gemini.ts";
import { db } from "../lib/db.ts";
import { ANWEISUNG_VERSION, SCHEMA, inRohEvents, prompt, type KiEvent, type KiSeite } from "./ki-seiten.ts";

const BASIS = "https://www.spittal-drau.at";
const LISTE = `${BASIS}/presse/stadtjournal`;

const SEITE: KiSeite = {
  id: "spittal-rathausjournal",
  name: "Spittal an der Drau – Rathausjournal (Veranstaltungen)",
  url: LISTE,
  land: "AT",
  region: "Kärnten",
  hinweis:
    "Das angehängte PDF ist das Rathausjournal der Stadtgemeinde Spittal an der Drau. Lies vor allem den Teil „Veranstaltungen“ (Veranstaltungskalender, Termine der Kulturinitiativen, Advent/Weihnachtsdorf, Konzerte, Märkte, Feste, Sport). " +
    "Ohne Ortsangabe ist der Ort Spittal an der Drau (z. B. Schloss Porcia, Stadtsaal, Kulturhaus, Bahnhofstraße, Neuer Platz, Stadtpark). Ortsteile wie Olsach-Molzbichl, St. Peter, Edling, Amlach gehören zu Spittal. " +
    "Weglassen: Sprechtage, Sitzungen, Blutspenden, Impfaktionen, Kurse, Beratungen, Jubiläen/Geburtstage und Berichte über vergangene Veranstaltungen.",
};

export const spittalRathausjournal: Quelle = {
  id: SEITE.id,
  name: SEITE.name,
  url: LISTE,
  art: "ki",
  land: "AT",
  horizontTage: 0, // KI-Ergebnis → keine automatische „verschwunden“-Markierung
  leerOk: true,
  async holen(k) {
    if (!kiVerfuegbar()) throw new Error("GEMINI_API_KEY fehlt – KI-Quellen übersprungen");
    // Neuestes Journal = erster PDF-Link der Liste („Ausgabe_November_2026.pdf“)
    const html = await k.holeText(LISTE);
    const pfad = html.match(/href="([^"]*\/stadtjournal\/[^"]+\.pdf)"/)?.[1];
    if (!pfad) throw new Error("Kein Rathausjournal-PDF auf der Seite gefunden – hat sich die Seite geändert?");
    const pdfUrl = new URL(pfad, BASIS).href;
    const pdf = await holeDatei(pdfUrl);
    if (!pdf) throw new Error(`PDF nicht abrufbar: ${pdfUrl}`);
    if (pdf.length > 18 * 1024 * 1024) throw new Error(`PDF zu groß für die KI (${Math.round(pdf.length / 1e6)} MB)`);
    k.log(`  Rathausjournal: ${pdfUrl.split("/").pop()} (${(pdf.length / 1e6).toFixed(1)} MB)`);

    const hash = createHash("sha256").update(`${ANWEISUNG_VERSION}|${SEITE.hinweis}|`).update(pdf).digest("hex");
    const { rows } = await db().query("SELECT inhalt_hash, ergebnis FROM ki_cache WHERE url = $1", [LISTE]);
    let liste: KiEvent[];
    if (rows[0]?.inhalt_hash === hash) {
      liste = rows[0].ergebnis.events ?? [];
      k.log(`  PDF unverändert – ${liste.length} Events aus dem Zwischenspeicher (keine KI nötig)`);
    } else {
      const antwort = await kiJson<{ events: KiEvent[] }>(
        prompt(SEITE, `(Der Inhalt steht im angehängten PDF ${pdfUrl}.)`),
        SCHEMA,
        { mimeType: "application/pdf", daten: pdf },
      );
      liste = antwort.events ?? [];
      await db().query(
        `INSERT INTO ki_cache (url, inhalt_hash, ergebnis) VALUES ($1, $2, $3)
         ON CONFLICT (url) DO UPDATE SET inhalt_hash = EXCLUDED.inhalt_hash, ergebnis = EXCLUDED.ergebnis, abgerufen = now()`,
        [LISTE, hash, JSON.stringify({ events: liste })],
      );
      k.log(`  KI hat ${liste.length} Events im PDF gefunden`);
    }
    // Link zum PDF statt zur Übersichtsliste – so sieht man die Termine gleich
    return { events: inRohEvents({ ...SEITE, url: pdfUrl }, liste), hinweise: [] };
  },
};
