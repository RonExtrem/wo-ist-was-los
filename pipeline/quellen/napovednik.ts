// Napovednik.com – der große slowenische Veranstaltungskalender (Konzerte, Theater, Kinderprogramm, Feste …).
// robots.txt erlaubt das Lesen der Seiten (gesperrt ist nur /api/ – das benutzen wir nicht).
// Weg: öffentliche Sitemap → einzelne Veranstaltungsseiten. Die Seiten haben feste Felder:
//   „Kaj:“ (was) · „Kdaj:“ (wann) · „Kje:“ (wo, mit Postleitzahl) · „Vstopnina:“ (Eintritt)
// Die Sitemap enthält auch alle alten Veranstaltungen – neuere haben höhere Nummern, die lesen wir zuerst.
// Vorbei-Seiten bekommen eine lange Pause, so werden nach den ersten Nächten nur noch neue Seiten abgerufen.
import { load } from "cheerio";
import type { Quelle, RohEvent } from "../typen.ts";
import type { KategorieId } from "../../lib/kategorien.ts";
import { wienZeit } from "../lib/zeit.ts";
import { bekannteUeberspringen } from "./meinbezirk.ts";
import { db } from "../lib/db.ts";

const ID = "napovednik";
const SITEMAP = "https://napovednik.com/sitemap.xml";
/** Höchstens so viele Seiten pro Lauf neu abrufen (Rest in den nächsten Nächten) */
const MAX_SEITEN = Number(process.env.NAPOVEDNIK_MAX ?? 900);
/** Seite ohne kommenden Termin: so lange Ruhe. Vorbei bleibt vorbei → sehr lange. */
const PAUSE_TAGE = 21;
const PAUSE_VORBEI_TAGE = 400;
const MAX_DAUER_TAGE = 100;

/** Rubrik (aus der Adresse) → Thema der App. Nicht genannte Rubriken werden nicht gesammelt. */
const RUBRIKEN: Record<string, KategorieId> = {
  "glasba/klasicna": "klassik-konzert",
  "glasba/jazz-blues": "jazz-blues",
  "glasba/pop-rock": "pop-rock-party",
  "glasba/alternativna-urbana": "pop-rock-party",
  "glasba/elektronska-klubska": "elektronik-dj",
  "glasba/narodnozabavna": "schlager-volksmusik",
  "glasba/mesana-vec-zvrsti": "konzert",
  "glasba/etno-glasbe-sveta": "konzert",
  "glasba/sansoni-kantavtorstvo": "konzert",
  "glasba/drugo": "konzert",
  "gledalisce/uprizoritev-performans": "klassik-kultur",
  "gledalisce/komedija": "klassik-kultur",
  "gledalisce/opera-balet": "klassik-kultur",
  "gledalisce/drama": "klassik-kultur",
  "gledalisce/stand-up-impro": "klassik-kultur",
  "gledalisce/muzikal": "klassik-kultur",
  "gledalisce/lutkovna-predstava": "familie-kinder",
  "gledalisce/kabaret-variete": "klassik-kultur",
  "gledalisce/drugo": "klassik-kultur",
  "za-otroke/predstave-za-otroke": "familie-kinder",
  "za-otroke/aktivnosti-za-otroke": "familie-kinder",
  "za-otroke/prireditve-za-otroke": "familie-kinder",
  "za-otroke/sport-za-otroke": "familie-kinder",
  "za-otroke/drugo": "familie-kinder",
  "razstave/likovna": "klassik-kultur",
  "razstave/fotografska": "klassik-kultur",
  "razstave/tematska": "klassik-kultur",
  "razstave/instalacija": "klassik-kultur",
  "razstave/arhitekturna": "klassik-kultur",
  "razstave/muzejska": "klassik-kultur",
  "razstave/kiparska": "klassik-kultur",
  "razstave/drugo": "klassik-kultur",
  "prireditve/kulturna-prireditev": "klassik-kultur",
  "prireditve/festival": "festival",
  "prireditve/kulinaricna-prireditev": "kulinarik-wein",
  "prireditve/sportna-prireditev": "sport",
  "prireditve/plesna-prireditev": "sonstiges",
  "prireditve/sejem": "messen-maerkte",
  "prireditve/drugo": "sonstiges",
  // bewusst nicht: Kino-Vorstellungen (prireditve/film), Kurse (izobrazevanja), Fitness (kondicija),
  // Ferienbetreuung, Geschäfts- und Kennenlern-Treffen
};

/** Zusätzliche Themen aus dem (slowenischen) Titel */
const ZUSATZ: [RegExp, KategorieId][] = [
  [/advent|božič|bozic|miklavž|silvestr|novoletn|praznični sejem|decembr/i, "advent"],
  [/veselica|kres\b|pustn|kurent|martinovanje|žegnanje|semenj/i, "feste-brauchtum"],
  [/vino|vinsk|kulinar|pivo|pivsk|gurman/i, "kulinarik-wein"],
  [/festival/i, "festival"],
  [/tek\b|maraton|kolesar|pohod|smučar|turnir|tekma/i, "sport"],
];

async function kuerzlichGeprueft(): Promise<Set<string>> {
  const { rows } = await db().query(
    `SELECT url FROM seiten_geprueft
      WHERE quelle_id = $1
        AND geprueft > now() - make_interval(days => CASE WHEN grund IN ('vorbei', 'Seite weg') THEN $2::int ELSE $3::int END)`,
    [ID, PAUSE_VORBEI_TAGE, PAUSE_TAGE]
  );
  return new Set(rows.map((r) => r.url as string));
}

/** Nummer am Ende der Adresse („…-6700“) – höher = neuer */
const nummer = (u: string) => Number(u.match(/-(\d+)$/)?.[1] ?? 0);

type Seite = ReturnType<typeof load>;

/** Feld „<b>Kdaj: </b>Wert“ – der Text neben der fett gedruckten Überschrift */
function feld($: Seite, name: string): string {
  const b = $("b, strong")
    .filter((_, e) => $(e).text().trim() === name)
    .first();
  if (!b.length) return "";
  return b.parent().text().replace(/\s+/g, " ").replace(name, "").trim();
}

/** Kurzbeschreibung: erster längerer Absatz im Inhalt */
function beschreibungLesen($: Seite): string | undefined {
  const absaetze = $("p")
    .map((_, e) => $(e).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((t) => t.length > 60 && !/^(Kaj|Kdaj|Kje|Vstopnina|Prireditelj|Objavljeno|Vpisal):/.test(t));
  return absaetze[0]?.slice(0, 300) || undefined;
}

/**
 * „Petek, 14.06.2024 od 21:00 do 22:30“ · „Četrtek, 11.07.2024 od 18:00 do nedelja, 10.11. 19:00“ ·
 * „Sobota, 05.12.2026 ob 20:00“ · „Sobota, 05.12.2026“
 */
export function kdajLesen(t: string): { beginn: Date; ende?: Date; ganz: boolean } | null {
  const s = t.replace(/\s+/g, " ");
  const a = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(?:od|ob)\s+(\d{1,2})[:.](\d{2}))?/);
  if (!a) return null;
  const [j, m, d] = [Number(a[3]), Number(a[2]), Number(a[1])];
  const ganz = a[4] == null;
  const beginn = wienZeit(j, m, d, ganz ? 0 : Number(a[4]), ganz ? 0 : Number(a[5]));
  let ende: Date | undefined;
  const rest = s.slice((a.index ?? 0) + a[0].length);
  const b = rest.match(/do\s+(?:[^\d,]+,\s*)?(?:(\d{1,2})\.(\d{1,2})\.(\d{4})?\s*)?(?:(\d{1,2})[:.](\d{2}))?/);
  if (b && (b[1] || b[4])) {
    const [em, ed] = b[1] ? [Number(b[2]), Number(b[1])] : [m, d];
    let ej = b[1] ? Number(b[3] || j) : j;
    // Ende ohne Jahr vor dem Beginn → nächstes Jahr („od 11.07.2024 … do 10.01.“)
    if (b[1] && !b[3] && (em < m || (em === m && ed < d))) ej = j + 1;
    const e = wienZeit(ej, em, ed, b[4] ? Number(b[4]) : 23, b[4] ? Number(b[5]) : 59);
    // „bis 23:59“ am selben Tag heißt: Ende unbekannt
    const selberTag = ej === j && em === m && ed === d;
    if (e > beginn && !(selberTag && b[4] === "23" && b[5] === "59")) ende = e;
  }
  return { beginn, ende, ganz };
}

/** „Kje:“ → Veranstaltungsort, Straße, PLZ und Ort */
function kjeLesen($: Seite): { venue: string; strasse: string; plz: string; ort: string; ausland: string | null } | null {
  const alles = feld($, "Kje:");
  if (!alles) return null;
  if (/na spletu|spletni dogodek|online/i.test(alles)) return null;
  const ausland = /avstrij|austria|österreich/i.test(alles) ? "AT" : /itali/i.test(alles) ? "IT" : /hrvaš|croatia|srbij|bosn|madžar|hungar|nemčij|german/i.test(alles) ? "X" : null;
  // „Gala Hala, Masarykova cesta 24, 1000 Ljubljana“ – hinten PLZ und Ort, vorne der Veranstaltungsort
  const teile = alles
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const iPlz = teile.findLastIndex((x) => /^\d{4}\s+\S/.test(x));
  if (iPlz < 0) return null;
  const m = teile[iPlz].match(/^(\d{4})\s+(.+)$/);
  if (!m) return null;
  teile.splice(iPlz);
  const venue = teile.shift() ?? "";
  return { venue, strasse: teile.join(", "), plz: m[1], ort: m[2].trim(), ausland };
}

export function seiteAuswerten(html: string, url: string, events: RohEvent[]): string {
  if (/>\s*POTEKEL\s*</.test(html)) return "vorbei";
  const rubrik = url.match(/^https:\/\/napovednik\.com\/([a-z-]+\/[a-z-]+)\//)?.[1] ?? "";
  const kat0 = RUBRIKEN[rubrik];
  if (!kat0) return "Rubrik";
  const $ = load(html);
  const titel = $("h1").first().text().replace(/\s+/g, " ").trim();
  if (!titel) return "kein Titel";
  if (/odpovedan|odpadl|preložen/i.test(titel)) return "abgesagt";
  const t = kdajLesen(feld($, "Kdaj:"));
  if (!t) return "ohne Datum";
  const jetzt = Date.now();
  const tage = t.ende ? (t.ende.getTime() - t.beginn.getTime()) / 86_400_000 : 0;
  if (tage > MAX_DAUER_TAGE) return "Dauerangebot";
  if ((t.ende ?? t.beginn).getTime() < jetzt - 3 * 3600_000) return "vorbei";
  if (t.beginn.getTime() > jetzt + 450 * 86_400_000) return "zu weit weg";

  const kje = kjeLesen($);
  if (!kje) return "ohne Ort";
  if (kje.ausland === "X") return "Ausland";
  const land = kje.ausland === "AT" ? "AT" : kje.ausland === "IT" ? "IT" : "SI";
  const landName = { AT: "Österreich", IT: "Italien", SI: "Slowenien" }[land];

  const eintritt = feld($, "Vstopnina:");
  const gratis = /brezplač|prost vstop|vstop prost/i.test(eintritt);

  const beschreibung = beschreibungLesen($);

  const kat = new Set<KategorieId>([kat0]);
  for (const [muster, k] of ZUSATZ) if (muster.test(titel)) kat.add(k);
  if (kat.size > 1) kat.delete("sonstiges");
  const bild = $('meta[property="og:image"]').attr("content");

  events.push({
    quelleId: ID,
    url,
    urlIstDetail: true,
    titel,
    beschreibung,
    originalsprache: "sl",
    beginn: t.beginn,
    ende: t.ende,
    ganztaegig: t.ganz,
    ortName: kje.venue && kje.venue !== kje.ort ? `${kje.venue}, ${kje.ort}` : kje.ort,
    adresse: [kje.strasse, `${kje.plz} ${kje.ort}`, landName].filter(Boolean).join(", "),
    land,
    kategorien: [...kat],
    preisText: eintritt && !gratis ? eintritt.slice(0, 80) : undefined,
    gratis: gratis || undefined,
    bildUrl: bild && /^https?:\/\//.test(bild) ? bild : undefined,
    freiluft: null,
    sicherheit: "sicher",
  });
  return "";
}

export const napovednik: Quelle = {
  id: ID,
  name: "Napovednik.com – Veranstaltungen in ganz Slowenien",
  url: SITEMAP,
  art: "html",
  land: "SI",
  horizontTage: 90,
  async holen(k) {
    const hinweise: string[] = [];
    const events: RohEvent[] = [];
    const xml = await k.holeText(SITEMAP);
    const alle = [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&")))]
      .filter((u) => /^https:\/\/napovednik\.com\/[a-z-]+\/[a-z-]+\/[^/]+-\d+$/.test(u))
      .filter((u) => RUBRIKEN[u.match(/^https:\/\/napovednik\.com\/([a-z-]+\/[a-z-]+)\//)?.[1] ?? ""])
      // Neueste zuerst
      .sort((a, b) => nummer(b) - nummer(a));
    const bekannt = await bekannteUeberspringen(ID, alle, k.trocken ?? false);
    const geprueft = await kuerzlichGeprueft();
    const offen = alle.filter((u) => !bekannt.has(u) && !geprueft.has(u));
    k.log(
      `  ${ID}: ${alle.length} Seiten, ${bekannt.size} bekannte und ${geprueft.size} geprüfte übersprungen, ${offen.length} offen` +
        (offen.length > MAX_SEITEN ? ` (diesmal ${MAX_SEITEN}, Rest in den nächsten Nächten)` : "")
    );

    const leer: { url: string; grund: string }[] = [];
    let abgerufen = 0;
    for (const url of offen.slice(0, MAX_SEITEN)) {
      try {
        const html = await k.holeText(url);
        abgerufen++;
        const vorher = events.length;
        const grund = seiteAuswerten(html, url, events);
        if (events.length === vorher) leer.push({ url, grund: grund || "leer" });
      } catch (err) {
        if (/HTTP 404|HTTP 410/.test((err as Error).message)) leer.push({ url, grund: "Seite weg" });
        else hinweise.push(`${url}: übersprungen (${(err as Error).message})`);
      }
    }
    if (leer.length && !k.trocken) {
      await db().query(
        `INSERT INTO seiten_geprueft (quelle_id, url, grund)
         SELECT $1, u, g FROM unnest($2::text[], $3::text[]) AS t(u, g)
         ON CONFLICT (quelle_id, url) DO UPDATE SET geprueft = now(), grund = EXCLUDED.grund`,
        [ID, leer.map((l) => l.url), leer.map((l) => l.grund)]
      );
    }
    const gruende = new Map<string, number>();
    for (const l of leer) gruende.set(l.grund, (gruende.get(l.grund) ?? 0) + 1);
    k.log(`  ${ID}: ${abgerufen} Seiten abgerufen, ${events.length} Termine, ohne Termin: ${[...gruende].map(([g, n]) => `${g} ${n}`).join(", ") || "keine"}`);
    return { events, hinweise };
  },
};
