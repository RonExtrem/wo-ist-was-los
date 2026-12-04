// Tourismus-Veranstaltungskalender mit öffentlicher Sitemap und schema.org-Event (JSON-LD) auf jeder Seite –
// gleiches Muster wie graz-tourismus.ts, aber für mehrere Seiten einstellbar (Steiermark, Salzburg, Osttirol …).
// Gelesen wird nur die öffentliche Seite selbst (keine private Schnittstelle wie Deskline-API).
import { load } from "cheerio";
import type { Quelle, RohEvent } from "../typen.ts";
import { kategorienAusText, freiluftAusText, type KategorieId } from "../../lib/kategorien.ts";
import { istWienMitternacht, ldZeit, wienTag } from "../lib/zeit.ts";
import { bekannteUeberspringen } from "./meinbezirk.ts";
import { nichtSammeln } from "../lib/aussortieren.ts";
import { db } from "../lib/db.ts";

export interface TourismusSeite {
  id: string;
  name: string;
  /** Sitemaps mit den Veranstaltungsseiten (auch ein Sitemap-Verzeichnis, dann siehe `unterSitemap`) */
  sitemaps: string[];
  /** Statt/zusätzlich zur Sitemap: Übersichtsseiten durchblättern (Seite 1, 2, … bis keine neuen Links mehr kommen) */
  listen?: { url: (seite: number) => string; maxSeiten: number };
  /** Land der Veranstaltungen (Standard Österreich) */
  land?: "AT" | "SI" | "IT";
  /** Sprache der Texte, wenn nicht Deutsch (slovenia.info schreibt auch auf der deutschen Seite oft Englisch) */
  sprache?: string;
  /** Aus einem Sitemap-Verzeichnis nur diese Unter-Sitemaps lesen (deren Adresse ändert sich manchmal) */
  unterSitemap?: RegExp;
  /** Adressen aus der Sitemap vorher umschreiben (z. B. wenn die Sitemap versehentlich auf einen Testserver zeigt) */
  urlUmschreiben?: (url: string) => string;
  /** Nur diese Adressen aus der Sitemap nehmen */
  urlMuster: RegExp;
  /** … und diese nicht (z. B. Region Graz – kommt schon von graz-tourismus) */
  ohne?: RegExp;
  /** Bundesland, in dem die Orte liegen (für die Ortssuche) */
  region: string;
  /** Ort, wenn die Seite keinen nennt */
  standardOrt: string;
  /** Die Seite schreibt Wiener Zeit, hängt aber „+00:00“ an (Osttirol) → Zone ignorieren */
  zoneFalsch?: boolean;
  horizontTage: number;
}

/** Höchstens so viele Seiten pro Lauf neu abrufen (der Rest kommt in den nächsten Nächten dran) */
const MAX_SEITEN = Number(process.env.TOURISMUS_MAX ?? 1200);
/** Seiten ohne brauchbaren Termin so lange nicht neu abrufen */
const PAUSE_TAGE = 21;
/** Länger laufende „Veranstaltungen“ sind Dauerangebote (Wochenmarkt Jänner–Dezember, Konzertreihe Mai–Dezember) */
const MAX_DAUER_TAGE = 100;
/** Gewöhnliche Gottesdienste (Pfarren tragen jede Messe ein) – Brauchtum wie Christmette oder Speisensegnung bleibt */
const GOTTESDIENST = /gottesdienst|heilige messe|hl\. ?messe|\bmesse am\b|andacht|rosenkranz|abendmahl|osternacht/i;
/** Führungen/Touren über Wochen: wiederkehrendes Angebot, kein Termin */
const FUEHRUNG = /\b(führung|fuehrung|rundgang|stadtführung|tour|guided)\w*/i;

interface LdOrt {
  name?: string;
  address?: { streetAddress?: string; postalCode?: string; addressLocality?: string } | string;
  geo?: { latitude?: string | number; longitude?: string | number };
}
interface LdEvent {
  "@type"?: string | string[];
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  eventStatus?: string;
  image?: { contentUrl?: string; url?: string } | string | ({ url?: string } | string)[];
  location?: LdOrt | LdOrt[];
  geo?: { latitude?: string | number; longitude?: string | number };
  subEvent?: LdEvent[] | LdEvent;
}

const LAND_NAME = { AT: "Österreich", SI: "Slowenien", IT: "Italien" } as const;

const istEventTyp =(t: unknown) => /Event|Festival/.test(Array.isArray(t) ? t.join(" ") : String(t ?? ""));

/** Alle Event-Objekte aus den JSON-LD-Blöcken (auch in Listen und @graph) */
function ldEvents(html: string): LdEvent[] {
  const gefunden: LdEvent[] = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const d = JSON.parse(m[1]);
      const liste = Array.isArray(d) ? d : Array.isArray(d?.["@graph"]) ? d["@graph"] : [d];
      for (const x of liste) if (x && istEventTyp(x["@type"])) gefunden.push(x as LdEvent);
    } catch {
      /* kaputtes JSON ignorieren */
    }
  }
  return gefunden;
}

/** Text ohne HTML und mit aufgelösten Zeichen (&auml; → ä) */
const text = (s: string | undefined) =>
  s
    ? load(`<p>${s.replace(/<br\s*\/?>/gi, " ")}</p>`)
        .text()
        .replace(/\s+/g, " ")
        .trim()
    : "";

/** Zeitangabe lesen; bei falscher Zone („+00:00“, gemeint ist Wiener Zeit) die Zone weglassen */
function zeit(s: string | undefined, zoneFalsch: boolean, bisTagesende = false) {
  if (!s) return null;
  return ldZeit(zoneFalsch ? s.replace(/(Z|[+-]\d{2}:?\d{2})$/, "") : s, bisTagesende);
}

async function kuerzlichGeprueft(quelleId: string): Promise<Set<string>> {
  const { rows } = await db().query(
    `SELECT url FROM seiten_geprueft WHERE quelle_id = $1 AND geprueft > now() - make_interval(days => $2)`,
    [quelleId, PAUSE_TAGE]
  );
  return new Set(rows.map((r) => r.url as string));
}

export function tourismusQuelle(s: TourismusSeite): Quelle {
  return {
    id: s.id,
    name: s.name,
    url: s.sitemaps[0] ?? s.listen?.url(1) ?? "",
    art: "jsonld",
    land: s.land ?? "AT",
    horizontTage: s.horizontTage,
    async holen(k) {
      const hinweise: string[] = [];
      const events: RohEvent[] = [];
      const urls = new Set<string>();
      const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
      const umschreiben = s.urlUmschreiben ?? ((u: string) => u);
      for (const sm of s.sitemaps) {
        const xml = await k.holeText(sm);
        const teile = xml.includes("<sitemapindex") ? locs(xml).filter((u) => s.unterSitemap?.test(u)) : [];
        for (const x of teile.length ? await Promise.all(teile.map((u) => k.holeText(u))) : [xml])
          for (const u of locs(x).map(umschreiben)) if (s.urlMuster.test(u) && !s.ohne?.test(u)) urls.add(u);
      }
      if (s.listen) {
        for (let seite = 1; seite <= s.listen.maxSeiten; seite++) {
          const liste = s.listen.url(seite);
          const html = await k.holeText(liste);
          const vorher = urls.size;
          for (const m of html.matchAll(/href="([^"#]+)"/g)) {
            let u: string;
            try {
              u = new URL(m[1].replace(/&amp;/g, "&"), liste).href;
            } catch {
              continue;
            }
            if (s.urlMuster.test(u) && !s.ohne?.test(u)) urls.add(u);
          }
          if (urls.size === vorher) break; // Seite ohne neue Veranstaltungen → Ende der Liste
        }
      }
      const alle = [...urls];
      const bekannt = await bekannteUeberspringen(s.id, alle, k.trocken ?? false);
      const geprueft = await kuerzlichGeprueft(s.id);
      const offen = alle.filter((u) => !bekannt.has(u) && !geprueft.has(u));
      k.log(
        `  ${s.id}: ${alle.length} Seiten, ${bekannt.size} bekannte und ${geprueft.size} kürzlich geprüfte übersprungen, ${offen.length} offen` +
          (offen.length > MAX_SEITEN ? ` (diesmal ${MAX_SEITEN}, Rest in den nächsten Nächten)` : "")
      );

      const leer: { url: string; grund: string }[] = [];
      const nichtGeladen: string[] = [];
      let abgerufen = 0;
      for (const url of offen.slice(0, MAX_SEITEN)) {
        try {
          const html = await k.holeText(url);
          abgerufen++;
          const vorher = events.length;
          const grund = seiteAuswerten(html, url, s, events);
          if (events.length === vorher) leer.push({ url, grund });
        } catch (err) {
          // Veraltete Einträge in der Sitemap (Seite gibt es nicht mehr) wie „ohne Termin“ behandeln
          if (/HTTP 404|HTTP 410/.test((err as Error).message)) leer.push({ url, grund: "Seite weg" });
          else {
            nichtGeladen.push(url);
            hinweise.push(`${url}: übersprungen (${(err as Error).message})`);
          }
        }
      }
      if (nichtGeladen.length) hinweise.unshift(`${nichtGeladen.length} Seiten diesmal nicht geladen (nächstes Mal neuer Versuch)`);

      // Seiten, die nur gerade nicht geladen haben: ihre Termine als „gesehen“ zählen,
      // sonst stünden sie nach dem Lauf fälschlich als „möglicherweise abgesagt“ da
      if (nichtGeladen.length && !k.trocken) {
        await db().query(
          `UPDATE events SET zuletzt_gesehen = now()
            WHERE status IN ('aktiv', 'geaendert')
              AND id IN (SELECT event_id FROM event_links WHERE quelle_id = $1 AND url = ANY($2::text[]))`,
          [s.id, nichtGeladen]
        );
      }

      // Seiten ohne brauchbaren Termin merken → ein paar Wochen Ruhe
      if (leer.length && !k.trocken) {
        await db().query(
          `INSERT INTO seiten_geprueft (quelle_id, url, grund)
           SELECT $1, u, g FROM unnest($2::text[], $3::text[]) AS t(u, g)
           ON CONFLICT (quelle_id, url) DO UPDATE SET geprueft = now(), grund = EXCLUDED.grund`,
          [s.id, leer.map((l) => l.url), leer.map((l) => l.grund)]
        );
      }
      const gruende = new Map<string, number>();
      for (const l of leer) gruende.set(l.grund, (gruende.get(l.grund) ?? 0) + 1);
      k.log(`  ${s.id}: ${abgerufen} Seiten abgerufen, ohne Termin: ${[...gruende].map(([g, n]) => `${g} ${n}`).join(", ") || "keine"}`);
      return { events, hinweise };
    },
  };
}

const ENGLISCH: [RegExp, string][] = [
  [/christmas|advent|nativity|santa claus|new year market|festive december/i, "Advent Weihnachtsmarkt"],
  [/carnival|shrovetide|kurent/i, "Fasching Brauchtum"],
  [/exhibition|gallery|museum/i, "Ausstellung"],
  [/theatre|theater|opera|ballet|play\b|comedy/i, "Theater"],
  [/concert|recital/i, "Konzert"],
  [/orchestra|philharmonic|symphon|choir|chamber music/i, "Orchester Klassik"],
  [/\bjazz|blues/i, "Jazz"],
  [/\bwine|culinar|food|gastro|tasting|cuisine|chestnut|truffle|cheese/i, "Kulinarik Wein"],
  [/\bfair\b|market|flea/i, "Markt"],
  [/marathon|\brun\b|race|cycling|\bcup\b|championship|ski jump|tournament|regatta/i, "Sport"],
  [/children|kids|family|puppet/i, "Kinder Familie"],
  [/folk|traditional|village feast|harvest|festival of/i, "Brauchtum Fest"],
  [/vintage cars?|oldtimer|classic cars?|tractor/i, "Oldtimer"],
];
function englischeStichwoerter(t: string): string {
  return ENGLISCH.filter(([re]) => re.test(t))
    .map(([, de]) => de)
    .join(" ");
}

/** Abgekürzte Ortsnamen ausschreiben, sonst findet die Ortssuche sie nicht („Kals a. Gr.“ → „Kals am Großglockner“) */
function ortAusschreiben(ort: string): string {
  return ort
    .replace(/\s+a\.\s*Gr\.?$/i, " am Großglockner")
    .replace(/\s+i\.\s*O\.?$/i, " in Osttirol")
    .replace(/\s+i\.\s*D\.?$/i, " in Defereggen")
    .replace(/\s+i\.\s*W\.?$/i, " im Walde");
}

/** Eine Seite lesen; brauchbare Termine an `events` anhängen. Rückgabe: Grund, falls nichts dabei war. */
function seiteAuswerten(html: string, url: string, s: TourismusSeite, events: RohEvent[]): string {
  const ld = ldEvents(html);
  if (!ld.length) return "kein Event";
  // Manche Seiten haben das Event doppelt (slovenia.info) – das mit richtiger Adresse (Ort) nehmen
  const mitOrt = (x: LdEvent) => {
    const o = Array.isArray(x.location) ? x.location[0] : x.location;
    return typeof o?.address === "object" && !!o.address?.addressLocality;
  };
  const ev = ld.find(mitOrt) ?? ld[0];
  const titel = text(ev.name);
  if (!titel) return "kein Titel";
  if (/Cancelled|Postponed/i.test(ev.eventStatus ?? "") || /^abgesagt\b/i.test(titel)) return "abgesagt";
  if (nichtSammeln(titel)) return "Kurs/Beratung";
  if (GOTTESDIENST.test(titel)) return "Gottesdienst";

  // Termine: Serie mit Einzelterminen (subEvent) oder ein einzelner Zeitraum
  const unter = ev.subEvent ? (Array.isArray(ev.subEvent) ? ev.subEvent : [ev.subEvent]) : [];
  const roh = (unter.length ? unter : [ev]).map((x) => ({ start: x.startDate, ende: x.endDate }));
  const jetzt = Date.now();
  const termine: { beginn: Date; ende?: Date; ganz: boolean }[] = [];
  let dauer = false;
  for (const r of roh) {
    const b = zeit(r.start, !!s.zoneFalsch);
    if (!b) continue;
    const e = zeit(r.ende, !!s.zoneFalsch, true);
    let ende = e && e.zeit > b.zeit ? e.zeit : undefined;
    // „bis 23:59“ am selben Tag heißt: Ende unbekannt
    if (ende && wienTag(ende) === wienTag(b.zeit) && /23:59/.test(r.ende ?? "")) ende = undefined;
    // Osttirol: Ende ein paar Minuten nach Beginn = Ende unbekannt
    if (ende && ende.getTime() - b.zeit.getTime() < 20 * 60_000) ende = undefined;
    const tage = ende ? (ende.getTime() - b.zeit.getTime()) / 86_400_000 : 0;
    if (tage > MAX_DAUER_TAGE || (tage > 14 && FUEHRUNG.test(titel))) {
      dauer = true;
      continue;
    }
    if ((ende ?? b.zeit).getTime() < jetzt - 3 * 3600_000) continue;
    if (b.zeit.getTime() > jetzt + 450 * 86_400_000) continue;
    termine.push({ beginn: b.zeit, ende, ganz: b.nurDatum || istWienMitternacht(b.zeit) });
  }
  if (!termine.length) return dauer ? "Dauerangebot" : "vorbei";
  termine.sort((a, b) => a.beginn.getTime() - b.beginn.getTime());

  const orte = Array.isArray(ev.location) ? ev.location : ev.location ? [ev.location] : [];
  const o = orte[0] ?? {};
  const adr = typeof o.address === "string" ? { streetAddress: o.address } : (o.address ?? {});
  const strasse = text(adr.streetAddress);
  // Manche Seiten schreiben den Ort ins Straßenfeld („Lienz“)
  const venue = text(o.name);
  const geo = ev.geo ?? o.geo;
  const lat = Number(geo?.latitude);
  const lng = Number(geo?.longitude);
  // Grobes Rechteck um das Sammelgebiet (Österreich, Slowenien, Norditalien) – Ausreißer wie 0/0 fallen weg
  const mitPunkt = Number.isFinite(lat) && Number.isFinite(lng) && lat > 45.3 && lat < 49.1 && lng > 9.5 && lng < 17.2;
  const ortText = ortAusschreiben(text(adr.addressLocality) || (!adr.postalCode && strasse && !/\d/.test(strasse) ? strasse : ""));
  // Ohne Ort, Postleitzahl und Koordinaten lässt sich nichts finden (sonst landet es in der Mitte des Bundeslands)
  if (!ortText && !adr.postalCode && !mitPunkt && !s.standardOrt) return "ohne Ort";
  const ort = ortText || s.standardOrt || venue;
  const beschreibung = text(ev.description).slice(0, 300) || undefined;
  const t = `${titel} ${beschreibung ?? ""}`;
  // Englische Texte (slovenia.info): ein paar Schlüsselwörter auf Deutsch dazuschreiben, damit die Themen-Erkennung greift
  const kat = new Set<KategorieId>(kategorienAusText(s.sprache === "en" ? `${t} ${englischeStichwoerter(t)}` : t));
  if (kat.size > 1) kat.delete("sonstiges");
  if (!kat.size) kat.add("sonstiges");
  const bildRoh = Array.isArray(ev.image) ? ev.image[0] : ev.image;
  const bild = typeof bildRoh === "string" ? bildRoh : (bildRoh as { contentUrl?: string; url?: string } | undefined)?.contentUrl ?? bildRoh?.url;

  // Höchstens die nächsten 3 Termine (wie bei meinbezirk) – die App fasst sie zu „weitere Termine“ zusammen
  for (const tm of termine.slice(0, 3)) {
    events.push({
      quelleId: s.id,
      url,
      urlIstDetail: true,
      titel,
      beschreibung,
      beginn: tm.beginn,
      ende: tm.ende,
      ganztaegig: tm.ganz,
      ortName: venue && ort && venue !== ort ? `${venue}, ${ort}` : venue || ort || s.region,
      adresse: [strasse !== ort ? strasse : "", `${adr.postalCode ?? ""} ${ort}`.trim(), LAND_NAME[s.land ?? "AT"]].filter(Boolean).join(", "),
      land: s.land ?? "AT",
      region: s.region,
      ...(mitPunkt ? { lat, lng } : {}),
      // Bundesländer kennt die Ortssuche nur in Österreich – sonst nur das Land prüfen (übernimmt speichern.ts)
      ...((s.land ?? "AT") === "AT" ? { erlaubteRegionen: [s.region] } : {}),
      ...(s.sprache ? { originalsprache: s.sprache } : {}),
      kategorien: [...kat],
      bildUrl: bild && /^https?:\/\//.test(bild) ? bild : undefined,
      freiluft: freiluftAusText(t),
      sicherheit: "sicher",
    });
  }
  return "";
}

// ── Die einzelnen Kalender ──
export const TOURISMUS_SEITEN: TourismusSeite[] = [
  {
    id: "steiermark-tourismus",
    name: "Steiermark Tourismus – Veranstaltungen (steiermark.com)",
    sitemaps: ["https://www.steiermark.com/sitemap.event.xml"],
    // Seit dem Umbau (Dez. 2026) nennt die Sitemap den Testserver „stage2025.steiermark.com“ (braucht Passwort) –
    // dieselben Seiten gibt es öffentlich unter www.steiermark.com
    urlUmschreiben: (u) => u.replace(/^https:\/\/stage\d*\.steiermark\.com\//, "https://www.steiermark.com/"),
    urlMuster: /^https:\/\/www\.steiermark\.com\/de\/.+_ed_\d+$/,
    // Graz kommt schon vollständig von graztourismus.at
    ohne: /\/de\/Region-Graz\//,
    region: "Steiermark",
    standardOrt: "",
    horizontTage: 120,
  },
  {
    id: "salzburg-tourismus",
    name: "Tourismus Salzburg – Veranstaltungskalender (salzburg.info)",
    sitemaps: ["https://salzburg.info/sitemap.demi_links.xml"],
    urlMuster: /^https:\/\/www\.salzburg\.info\/de\/veranstaltungen\/veranstaltungskalender\/[^/]+_event_\d+$/,
    region: "Salzburg",
    standardOrt: "Salzburg",
    horizontTage: 120,
  },
  {
    id: "osttirol-tourismus",
    name: "Osttirol – alle Veranstaltungen (osttirol.com)",
    sitemaps: ["https://www.osttirol.com/sitemap.xml"],
    unterSitemap: /sitemap=webxBookingemoEvent/,
    urlMuster: /^https:\/\/www\.osttirol\.com\/events-kultur\/alle-veranstaltungen\/detail\/event\/[^/?#]+$/,
    region: "Tirol",
    standardOrt: "Lienz",
    zoneFalsch: true,
    horizontTage: 120,
  },
  {
    id: "burgenland-tourismus",
    name: "Burgenland Tourismus – Veranstaltungen (burgenland.info)",
    sitemaps: ["https://www.burgenland.info/sitemap.xml"],
    // Die Veranstaltungen stecken in den dataCycle-Teilen der Sitemap (mehrere Seiten)
    unterSitemap: /sitemap=dataCycle/,
    urlMuster: /^https:\/\/www\.burgenland\.info\/dc\/detail\/Veranstaltung\/[^/?#]+$/,
    region: "Burgenland",
    standardOrt: "",
    horizontTage: 120,
  },
  {
    // Bezirksblatt für ganz Oberösterreich; robots.txt lädt KI-Sammler ausdrücklich ein. Eigene Event-Sitemap (~1.200 Seiten).
    // „oticket“ = weiterverkaufte Ticket-Angebote (viele Gutscheine), „oesterreich“/„simbach“ = außerhalb OÖ → weg.
    id: "tips-ooe",
    name: "Tips – Veranstaltungen in Oberösterreich (tips.at)",
    sitemaps: ["https://www.tips.at/sitemap"],
    unterSitemap: /\/sitemap\/events\/page\/\d+$/,
    urlMuster: /^https:\/\/www\.tips\.at\/events\/[a-z-]+\/\d+-[^/?#]+$/,
    ohne: /\/events\/(oticket|oesterreich|simbach)\//,
    region: "Oberösterreich",
    standardOrt: "",
    horizontTage: 120,
  },
  {
    // Offizielle Tourismusseite Sloweniens: ~100 ausgewählte Veranstaltungen im ganzen Land, JSON-LD mit Koordinaten.
    // Die Sitemap (.xml.gz) liefert 502 → Übersicht durchblättern (?page=1 … ~6).
    id: "slovenia-info",
    name: "Slowenien – Veranstaltungen (slovenia.info)",
    sitemaps: [],
    listen: { url: (n) => `https://www.slovenia.info/de/aktivitaten/veranstaltungen?page=${n}`, maxSeiten: 15 },
    urlMuster: /^https:\/\/www\.slovenia\.info\/de\/aktivitaten\/veranstaltungen\/\d+-[^/?#]+$/,
    land: "SI",
    sprache: "en",
    region: "Slowenien",
    standardOrt: "",
    horizontTage: 60,
  },
];
