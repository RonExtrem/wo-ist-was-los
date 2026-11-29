// Region Villach Tourismus (visitvillach.at): Villach, Faaker See, Ossiacher See, Gerlitzen, Ledenitzen …
// Der Stadt-Kalender von villach.at kommt aus Deskline (private Schnittstelle, nicht angezapft). visitvillach.at hat aber
// eine öffentliche Sitemap aller Veranstaltungsseiten (/de/events.xml, robots.txt erlaubt alles) mit schema.org-Event je Seite.
// Achtung: „location“ im JSON-LD ist oft die Adresse des VERANSTALTERS (z. B. Linz) – der echte Ort steht im Abschnitt
// „Veranstaltungsort“ (#address) der Seite.
import * as cheerio from "cheerio";
import type { Quelle, RohEvent } from "../typen.ts";
import { kategorienAusText, freiluftAusText, type KategorieId } from "../../lib/kategorien.ts";
import { istWienMitternacht, ldZeit, wienTag } from "../lib/zeit.ts";
import { bekannteUeberspringen, bundeslandAusPlz } from "./meinbezirk.ts";
import { nichtSammeln } from "../lib/aussortieren.ts";

const BASIS = "https://www.visitvillach.at";
const ID = "visitvillach";

interface LdEvent {
  "@type"?: string;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  eventStatus?: string;
  image?: string[] | string;
}

function ldEvent(html: string): LdEvent | null {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const d = JSON.parse(m[1]);
      for (const x of Array.isArray(d) ? d : [d]) if (x?.["@type"] === "Event") return x as LdEvent;
    } catch {
      /* kaputtes JSON ignorieren */
    }
  }
  return null;
}

/** „/de/faaker-see/events/…“ → „Faaker See“ (nur als Ersatz, wenn die Seite keinen Veranstaltungsort nennt) */
function ortAusPfad(url: string): string | undefined {
  const teil = new URL(url).pathname.split("/")[2];
  // „/de/page/events/…“ = allgemeine Seite der Region → Villach
  if (!teil || teil === "page") return "Villach";
  return teil
    .split("-")
    .map((w) => (["am", "an", "der", "im", "bei", "see"].includes(w) && w !== "see" ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

export const visitVillach: Quelle = {
  id: ID,
  name: "Region Villach Tourismus (visitvillach.at)",
  url: `${BASIS}/de/events.xml`,
  art: "jsonld",
  land: "AT",
  horizontTage: 120,
  async holen(k) {
    const hinweise: string[] = [];
    const events: RohEvent[] = [];
    const sitemap = await k.holeText(`${BASIS}/de/events.xml`);
    const urls = [...new Set([...sitemap.matchAll(/<loc>(https:\/\/www\.visitvillach\.at\/de\/[^<\s]+\/events\/[^<\s]+)<\/loc>/g)].map((m) => m[1].trim()))];
    const skip = await bekannteUeberspringen(ID, urls, k.trocken ?? false);
    k.log(`  visitvillach: ${urls.length} Veranstaltungsseiten, ${skip.size} bekannte diesmal übersprungen`);
    const jetzt = Date.now();
    let ohneTermin = 0;
    let aussortiert = 0;

    for (const url of urls) {
      if (skip.has(url)) continue;
      try {
        const html = await k.holeText(url);
        const ev = ldEvent(html);
        if (!ev) {
          ohneTermin++; // kein künftiger Termin (z. B. Wochenmarkt außerhalb der Saison)
          continue;
        }
        const titel = (ev.name ?? "").replace(/\s+/g, " ").trim();
        if (!titel || /^abgesagt\b/i.test(titel) || /Cancelled|Postponed/i.test(ev.eventStatus ?? "")) continue;
        if (nichtSammeln(titel)) {
          aussortiert++;
          continue;
        }

        const b = ldZeit(ev.startDate);
        if (!b) continue;
        const e = ldZeit(ev.endDate, true);
        let ende = e && e.zeit > b.zeit ? e.zeit : undefined;
        if (ende && e?.nurDatum && wienTag(ende) === wienTag(b.zeit)) ende = undefined;
        if ((ende ?? b.zeit).getTime() < jetzt - 3 * 3600_000) continue;

        // Echter Veranstaltungsort: „Europaplatz 1“ / „9500 Villach“
        const $ = cheerio.load(html);
        const zeilen = $('#address [class^="Address_address"] p')
          .map((_, p) => $(p).text().replace(/\s+/g, " ").trim())
          .get()
          .filter(Boolean);
        const plzZeile = zeilen.find((z) => /^\d{4}\s+\S/.test(z));
        const plz = plzZeile?.match(/^(\d{4})/)?.[1];
        const ortschaft = plzZeile?.replace(/^\d{4}\s+/, "") ?? ortAusPfad(url);
        if (!ortschaft) continue;
        const strasse = zeilen.filter((z) => z !== plzZeile).join(", ");

        const beschreibung = (ev.description ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || undefined;
        const text = `${titel} ${beschreibung ?? ""}`;
        const kategorien = new Set<KategorieId>(kategorienAusText(text));
        if (kategorien.size > 1) kategorien.delete("sonstiges");
        if (!kategorien.size) kategorien.add("sonstiges");
        const bilder = Array.isArray(ev.image) ? ev.image : ev.image ? [ev.image] : [];

        events.push({
          quelleId: ID,
          url,
          urlIstDetail: true,
          titel,
          beschreibung,
          beginn: b.zeit,
          ende,
          ganztaegig: b.nurDatum || (!!ende && wienTag(ende) !== wienTag(b.zeit) && istWienMitternacht(b.zeit)),
          ortName: [strasse, ortschaft].filter(Boolean).join(", "),
          adresse: [strasse, plzZeile ?? ortschaft, "Österreich"].filter(Boolean).join(", "),
          land: "AT",
          region: bundeslandAusPlz(plz) ?? "Kärnten",
          erlaubteRegionen: ["Kärnten"],
          kategorien: [...kategorien],
          bildUrl: bilder[0],
          freiluft: freiluftAusText(text),
          sicherheit: "sicher",
        });
      } catch (err) {
        hinweise.push(`${url}: übersprungen (${(err as Error).message})`);
      }
    }
    k.log(`  visitvillach: ${ohneTermin} ohne künftigen Termin, ${aussortiert} Kurse/Yoga u. ä. weggelassen`);
    return { events, hinweise };
  },
};
