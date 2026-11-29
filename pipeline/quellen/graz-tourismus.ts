// Veranstaltungskalender von Graz Tourismus (graztourismus.at): große Konzerte (Stadthalle, Oper, Orpheum …), Bälle,
// Märkte, Festivals. Öffentliche Sitemap (/sitemap.event.xml, robots.txt erlaubt sie), je Seite ein schema.org-Event
// mit Koordinaten.
import type { Quelle, RohEvent } from "../typen.ts";
import { kategorienAusText, freiluftAusText, type KategorieId } from "../../lib/kategorien.ts";
import { istWienMitternacht, ldZeit, wienTag } from "../lib/zeit.ts";
import { bekannteUeberspringen } from "./meinbezirk.ts";
import { nichtSammeln } from "../lib/aussortieren.ts";

const BASIS = "https://www.graztourismus.at";
const ID = "graz-tourismus";

interface LdEvent {
  "@type"?: string;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  eventStatus?: string;
  image?: { contentUrl?: string; url?: string } | string;
  location?: {
    name?: string;
    address?: { streetAddress?: string; postalCode?: string; addressLocality?: string; addressRegion?: string };
  };
  geo?: { latitude?: string | number; longitude?: string | number };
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

const text = (s: string | undefined) =>
  (s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const grazTourismus: Quelle = {
  id: ID,
  name: "Graz Tourismus – Veranstaltungskalender",
  url: `${BASIS}/sitemap.event.xml`,
  art: "jsonld",
  land: "AT",
  horizontTage: 120,
  async holen(k) {
    const hinweise: string[] = [];
    const events: RohEvent[] = [];
    const sitemap = await k.holeText(`${BASIS}/sitemap.event.xml`);
    const urls = [
      ...new Set(
        [...sitemap.matchAll(/<loc>(https:\/\/www\.graztourismus\.at\/de\/veranstaltungen\/veranstaltungskalender\/[^<\s]+)<\/loc>/g)].map((m) =>
          m[1].trim()
        )
      ),
    ];
    const skip = await bekannteUeberspringen(ID, urls, k.trocken ?? false);
    k.log(`  graz-tourismus: ${urls.length} Veranstaltungsseiten, ${skip.size} bekannte diesmal übersprungen`);
    let ohneTermin = 0;

    for (const url of urls) {
      if (skip.has(url)) continue;
      try {
        const ev = ldEvent(await k.holeText(url));
        if (!ev) {
          ohneTermin++;
          continue;
        }
        const titel = text(ev.name);
        if (!titel || /Cancelled|Postponed/i.test(ev.eventStatus ?? "") || /^abgesagt\b/i.test(titel) || nichtSammeln(titel)) continue;
        const b = ldZeit(ev.startDate);
        if (!b) continue;
        const e = ldZeit(ev.endDate, true);
        let ende = e && e.zeit > b.zeit ? e.zeit : undefined;
        // „bis 23:59“ am selben Tag heißt: Ende unbekannt
        if (ende && wienTag(ende) === wienTag(b.zeit) && /23:59/.test(ev.endDate ?? "")) ende = undefined;
        if ((ende ?? b.zeit).getTime() < Date.now() - 3 * 3600_000) {
          ohneTermin++;
          continue;
        }
        const adr = ev.location?.address ?? {};
        const ort = text(adr.addressLocality) || "Graz";
        const venue = text(ev.location?.name);
        const beschreibung = text(ev.description).slice(0, 300) || undefined;
        const t = `${titel} ${beschreibung ?? ""}`;
        const kat = new Set<KategorieId>(kategorienAusText(t));
        if (kat.size > 1) kat.delete("sonstiges");
        if (!kat.size) kat.add("sonstiges");
        const lat = Number(ev.geo?.latitude);
        const lng = Number(ev.geo?.longitude);
        const bild = typeof ev.image === "string" ? ev.image : (ev.image?.contentUrl ?? ev.image?.url);
        const ganzerTag = b.nurDatum || istWienMitternacht(b.zeit);
        events.push({
          quelleId: ID,
          url,
          urlIstDetail: true,
          titel,
          beschreibung,
          beginn: b.zeit,
          ende,
          ganztaegig: ganzerTag,
          ortName: venue && venue !== ort ? `${venue}, ${ort}` : ort,
          adresse: [text(adr.streetAddress), `${adr.postalCode ?? ""} ${ort}`.trim(), "Österreich"].filter(Boolean).join(", "),
          land: "AT",
          region: text(adr.addressRegion) || "Steiermark",
          ...(Number.isFinite(lat) && Number.isFinite(lng) && lat > 46 && lat < 48 && lng > 13 && lng < 17 ? { lat, lng } : {}),
          erlaubteRegionen: ["Steiermark"],
          kategorien: [...kat],
          bildUrl: bild,
          freiluft: freiluftAusText(t),
          sicherheit: "sicher",
        });
      } catch (err) {
        hinweise.push(`${url}: übersprungen (${(err as Error).message})`);
      }
    }
    k.log(`  graz-tourismus: ${ohneTermin} ohne künftigen Termin`);
    return { events, hinweise };
  },
};
