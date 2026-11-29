// Musikfestivals aller Richtungen in Österreich, Slowenien und Italien – von festival-alarm.com
// (Festivalkalender pro Jahr, eine große Tabelle mit schema.org-Event-Markup; keine robots.txt-Sperre).
// Michi: „alles, was an Festivals aufpoppt“ – Nova Rock, Electric Love, Woodstock der Blasmusik, Donauinselfest …
// Zu weit Entferntes (Florenz, Bergamo …) fällt beim Speichern von selbst weg (Sammelgebiet).
import * as cheerio from "cheerio";
import type { Quelle, RohEvent } from "../typen.ts";
import { kategorienAusText, type KategorieId } from "../../lib/kategorien.ts";
import { wienTagesende, wienZeit } from "../lib/zeit.ts";
import { bundeslandAusPlz } from "./meinbezirk.ts";

const BASIS = "https://www.festival-alarm.com";
const ID = "festival-alarm";
const LAENDER = { AT: "Österreich", SI: "Slowenien", IT: "Italien" } as const;
/** Keine Musikfestivals */
const KEINE_MUSIK = /sport festivals|conventions|film festivals|comedy festivals|yoga/i;

function datum(s: string | undefined): Date | null {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? wienZeit(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

export const festivalAlarm: Quelle = {
  id: ID,
  name: "Festivals in Österreich, Slowenien & Italien (festival-alarm.com)",
  url: `${BASIS}/Festivals-${new Date().getFullYear() + 1}`,
  art: "html",
  land: "AT",
  horizontTage: 300,
  async holen(k) {
    const hinweise: string[] = [];
    const events: RohEvent[] = [];
    const jahr = new Date().getFullYear();
    const heute = Date.now();
    let ohneMusik = 0;

    for (const j of [jahr, jahr + 1]) {
      let html: string;
      try {
        html = await k.holeText(`${BASIS}/Festivals-${j}`);
      } catch (err) {
        hinweise.push(`Festivals-${j}: ${(err as Error).message}`);
        continue;
      }
      const $ = cheerio.load(html);
      $('tr.event-wrapper[itemtype*="schema.org/Event"]').each((_, tr) => {
        const z = $(tr);
        const land = z.find('[itemprop="addressCountry"]').first().text().trim().toUpperCase() as keyof typeof LAENDER;
        if (!(land in LAENDER)) return;
        const titel = z.find('[itemprop="name"]').first().text().replace(/\s+/g, " ").trim();
        const link = z.find("td.event-title a").attr("href");
        const beginn = datum(z.find('[itemprop="startDate"]').attr("content"));
        if (!titel || !link || !beginn) return;
        const endTag = datum(z.find('[itemprop="endDate"]').attr("content"));
        const ende = wienTagesende(endTag ?? beginn);
        if (ende.getTime() < heute) return;

        const rubrik = z.find("td.event-category").text().replace(/\s+/g, " ").trim(); // „Electro Festivals“
        const genres = z.find("td.event-genre").text().replace(/\s+/g, " ").trim(); // „Dance, Electro, House“
        const spalten = z.children("td").map((_, td) => $(td).text().replace(/\s+/g, " ").trim()).get();
        const draussen = spalten.includes("draußen") ? true : spalten.includes("drinnen") ? false : null;
        const ort = z.find('[itemprop="addressLocality"]').first().text().replace(/\s+/g, " ").trim();
        const plz = z.find('[itemprop="postalCode"]').first().text().trim();
        const strasse = z.find('[itemprop="streetAddress"]').first().text().replace(/\s+/g, " ").trim();
        const venue = z.find('[itemprop="location"] > [itemprop="name"]').first().text().replace(/\s+/g, " ").trim();
        if (!ort) return;

        // Musikrichtung aus den Genres (Volksmusik → Schlager & Volksmusik, Electro/House → DJ …), „Festivals“ zuerst
        const kat = new Set<KategorieId>(["festival"]);
        for (const x of kategorienAusText(`${genres} ${rubrik.replace(/festivals?/i, "")}`)) if (x !== "konzert") kat.add(x);
        const musik = [...kat].some((x) => x !== "festival" && x !== "klassik-kultur" && x !== "familie-kinder");
        if (KEINE_MUSIK.test(rubrik) && !musik) {
          ohneMusik++;
          return;
        }
        if (!musik && /volksmusik/i.test(genres)) kat.add("schlager-volksmusik");

        const tage = endTag ? Math.round((endTag.getTime() - beginn.getTime()) / 86_400_000) + 1 : 1;
        const ortsName = venue && !/^diverse/i.test(venue) && venue !== ort ? `${venue}, ${ort}` : ort;
        events.push({
          quelleId: ID,
          url: new URL(link, BASIS).href,
          urlIstDetail: true,
          titel,
          beschreibung:
            `${rubrik || "Festival"}${genres ? ` mit ${genres}` : ""}` +
            ` – ${tage === 1 ? "1 Tag" : `${tage} Tage`}${draussen === true ? ", Open Air" : draussen === false ? ", in der Halle" : ""}.`,
          beginn,
          ende,
          ganztaegig: true,
          ortName: ortsName,
          adresse: [strasse, `${plz} ${ort}`.trim(), LAENDER[land]].filter(Boolean).join(", "),
          land,
          region: land === "AT" ? (bundeslandAusPlz(plz) ?? undefined) : undefined,
          kategorien: [...kat],
          freiluft: draussen,
          sicherheit: "sicher",
        });
      });
    }
    k.log(`  festival-alarm: ${events.length} Festivals in AT/SI/IT${ohneMusik ? `, ${ohneMusik} ohne Musik weggelassen` : ""}`);
    return { events, hinweise };
  },
};
