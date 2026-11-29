// DJ-, Club- und Electronic-Events in ganz Österreich – electronicdancemusic.at (robots.txt erlaubt alles).
// /kalender/ hat alle Termine der nächsten ~5 Wochen als schema.org-ItemList, die Festival-Seiten (/festival/…)
// je ein schema.org-Event (Electric Love, Snowbombing, Rave on Snow …).
import type { Quelle, RohEvent } from "../typen.ts";
import { kategorienAusText, freiluftAusText, type KategorieId } from "../../lib/kategorien.ts";
import { ldZeit, wienTag } from "../lib/zeit.ts";
import { bundeslandAusPlz } from "./meinbezirk.ts";
import { nichtSammeln } from "../lib/aussortieren.ts";

const BASIS = "https://electronicdancemusic.at";
const ID = "edm-oesterreich";

interface LdEvent {
  "@type"?: string;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  eventStatus?: string;
  url?: string;
  image?: string | string[] | { url?: string };
  location?: {
    name?: string;
    address?: { streetAddress?: string; postalCode?: string; addressLocality?: string; addressRegion?: string; addressCountry?: string };
  };
}

function ldBloecke(html: string): unknown[] {
  const aus: unknown[] = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      aus.push(JSON.parse(m[1]));
    } catch {
      /* kaputtes JSON ignorieren */
    }
  }
  return aus;
}

const text = (s: string | undefined) =>
  (s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

function zuRoh(ev: LdEvent, url: string, urlIstDetail: boolean, istFestival: boolean): RohEvent | null {
  const titel = text(ev.name);
  if (!titel || /Cancelled|Postponed/i.test(ev.eventStatus ?? "") || nichtSammeln(titel)) return null;
  const b = ldZeit(ev.startDate);
  if (!b) return null;
  const e = ldZeit(ev.endDate, true);
  let ende = e && e.zeit > b.zeit ? e.zeit : undefined;
  if (ende && (ende.getTime() - b.zeit.getTime()) / 3600_000 > 20 * 24) ende = undefined;
  if ((ende ?? b.zeit).getTime() < Date.now() - 3 * 3600_000) return null;
  const adr = ev.location?.address ?? {};
  const land = (adr.addressCountry ?? "AT").toUpperCase();
  if (land !== "AT") return null;
  const ort = text(adr.addressLocality) || text(ev.location?.name);
  if (!ort) return null;
  const venue = text(ev.location?.name);
  const beschreibung = text(ev.description).slice(0, 300) || undefined;
  const t = `${titel} ${beschreibung ?? ""}`;
  // Alles hier ist elektronische Musik – dazu, was der Text sonst noch hergibt (Silvester, Ski …)
  const kat = new Set<KategorieId>(istFestival ? ["festival", "elektronik-dj"] : ["elektronik-dj"]);
  for (const x of kategorienAusText(t)) if (x !== "konzert" && x !== "pop-rock-party") kat.add(x);
  const bild = typeof ev.image === "string" ? ev.image : Array.isArray(ev.image) ? ev.image[0] : ev.image?.url;
  return {
    quelleId: ID,
    url,
    urlIstDetail,
    titel,
    beschreibung,
    beginn: b.zeit,
    ende,
    ganztaegig: b.nurDatum || (!!ende && wienTag(ende) !== wienTag(b.zeit) && istFestival),
    ortName: venue && venue !== ort ? `${venue}, ${ort}` : ort,
    adresse: [text(adr.streetAddress), `${adr.postalCode ?? ""} ${text(adr.addressLocality)}`.trim(), "Österreich"].filter(Boolean).join(", "),
    land: "AT",
    region: bundeslandAusPlz(adr.postalCode) ?? (text(adr.addressRegion) || undefined),
    kategorien: [...kat],
    bildUrl: bild,
    freiluft: freiluftAusText(t),
    sicherheit: "sicher",
  };
}

export const edmOesterreich: Quelle = {
  id: ID,
  name: "Electronic & DJ-Events Österreich (electronicdancemusic.at)",
  url: `${BASIS}/kalender/`,
  art: "jsonld",
  land: "AT",
  horizontTage: 30,
  async holen(k) {
    const hinweise: string[] = [];
    const events: RohEvent[] = [];

    // 1) Kalender: alle Termine der nächsten Wochen
    const kalender = await k.holeText(`${BASIS}/kalender/`);
    const items: LdEvent[] = [];
    for (const d of ldBloecke(kalender) as { "@type"?: string; itemListElement?: { item?: LdEvent }[] }[]) {
      if (d?.["@type"] === "ItemList") for (const i of d.itemListElement ?? []) if (i.item?.["@type"] === "Event") items.push(i.item);
    }
    // Manche Clubs verlinken nur ihre Programm-Übersicht → dann ist der Link keine Einzelseite
    const urlAnzahl = new Map<string, number>();
    for (const ev of items) if (ev.url) urlAnzahl.set(ev.url, (urlAnzahl.get(ev.url) ?? 0) + 1);
    for (const ev of items) {
      const url = ev.url || `${BASIS}/kalender/`;
      const roh = zuRoh(ev, url, !!ev.url && urlAnzahl.get(ev.url) === 1, /festival/i.test(ev.name ?? ""));
      if (roh) events.push(roh);
    }

    // 2) Festival-Seiten aus der Sitemap
    const sitemap = await k.holeText(`${BASIS}/sitemap-0.xml`);
    const festivals = [...new Set([...sitemap.matchAll(/<loc>(https:\/\/electronicdancemusic\.at\/festival\/[^<\s]+)<\/loc>/g)].map((m) => m[1]))];
    for (const url of festivals) {
      try {
        const html = await k.holeText(url);
        const ev = (ldBloecke(html) as LdEvent[]).find((d) => d?.["@type"] === "Event");
        const roh = ev && zuRoh(ev, url, true, true);
        if (roh) events.push(roh);
      } catch (err) {
        hinweise.push(`${url}: übersprungen (${(err as Error).message})`);
      }
    }
    k.log(`  edm-oesterreich: ${items.length} Kalender-Termine, ${festivals.length} Festival-Seiten`);
    return { events, hinweise };
  },
};
