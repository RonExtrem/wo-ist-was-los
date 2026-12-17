// Datums-Texte auf Österreichisch (Jänner!), Zeitzone Wien.

const ZONE = "Europe/Vienna";
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-AT", { timeZone: ZONE, ...o });

const tagMonat = fmt({ day: "numeric", month: "long" });
const wochentagKurz = fmt({ weekday: "short" });
const wochentagLang = fmt({ weekday: "long" });
const uhrzeit = fmt({ hour: "2-digit", minute: "2-digit" });
const jahrFmt = fmt({ year: "numeric" });
const tagSchluessel = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE });

export function wienTag(d: Date): string {
  return tagSchluessel.format(d);
}

function tagePlus(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}

/** Kalendertag von morgen in Wien (über Mittag gerechnet, damit Sommer-/Winterzeit nicht stört). */
function morgenTag(jetzt: Date): string {
  return wienTag(tagePlus(new Date(`${wienTag(jetzt)}T12:00:00Z`), 1));
}

/** „Heute“, „Morgen“ oder „Sa., 28. November“ */
export function tagText(iso: string, jetzt = new Date()): string {
  const d = new Date(iso);
  const t = wienTag(d);
  if (t === wienTag(jetzt)) return "Heute";
  if (t === morgenTag(jetzt)) return "Morgen";
  return `${wochentagKurz.format(d)} ${tagMonat.format(d)}`;
}

/** Überschrift für Datumsgruppen: „Heute · Donnerstag, 26. November“ */
export function tagUeberschrift(tag: string, jetzt = new Date()): string {
  const d = new Date(`${tag}T12:00:00`);
  const lang = `${wochentagLang.format(d)}, ${tagMonat.format(d)}`;
  if (tag === wienTag(jetzt)) return `Heute · ${lang}`;
  if (tag === morgenTag(jetzt)) return `Morgen · ${lang}`;
  return lang;
}

/** Zeitangabe für ein Event: „19:55 Uhr“, „ganztägig“ oder „15.–17. Jänner“ bei mehrtägigen. */
export function zeitText(e: { beginn: string; ende: string | null; ganztaegig: boolean }): string {
  const b = new Date(e.beginn);
  const en = e.ende ? new Date(e.ende) : null;
  // Über Mitternacht (z. B. 21:00–02:00) ist nicht mehrtägig – sonst ginge die Uhrzeit verloren
  const mehrtaegig = en && wienTag(en) !== wienTag(b) && (e.ganztaegig || en.getTime() - b.getTime() >= 20 * 3600_000);
  if (mehrtaegig) {
    // Über Jahre (ganzjährige Führungen, Ausstellungen bis Ende nächsten Jahres): mit Jahreszahlen –
    // sonst liest sich „1. Jänner – 31. Dezember“ wie ein einziges Jahr
    const jahrB = jahrFmt.format(b);
    const jahrE = jahrFmt.format(en);
    if (jahrB !== jahrE && en.getTime() - b.getTime() > 60 * 86_400_000) return `${tagMonat.format(b)} ${jahrB} – ${tagMonat.format(en)} ${jahrE}`;
    const gleicherMonat = fmt({ month: "long" }).format(b) === fmt({ month: "long" }).format(en);
    const bisText = tagMonat.format(en);
    const vonText = gleicherMonat ? fmt({ day: "numeric" }).format(b) + "." : tagMonat.format(b);
    return `${vonText} – ${bisText}`;
  }
  if (e.ganztaegig) return "ganztägig";
  // Ende nur zeigen, wenn es nach dem Beginn liegt (nie „19:00–01:00 Uhr“ am selben Tag)
  const ende = en && !e.ganztaegig && en > b ? `–${uhrzeit.format(en)}` : "";
  return `${uhrzeit.format(b)}${ende} Uhr`;
}

/** Kleines Kalenderblatt: { wochentag: "SA", tag: "28", monat: "Nov." } */
export function kalenderblatt(iso: string) {
  const d = new Date(iso);
  return {
    wochentag: wochentagKurz.format(d).replace(".", "").toUpperCase(),
    tag: fmt({ day: "numeric" }).format(d),
    monat: fmt({ month: "short" }).format(d),
  };
}

/** Läuft das Event gerade (mehrtägig, schon begonnen)? */
export function laeuftGerade(e: { beginn: string; ende: string | null }, jetzt = new Date()): boolean {
  return new Date(e.beginn) < jetzt && !!e.ende && new Date(e.ende) > jetzt;
}

/**
 * „läuft bis 31. Dez“ – mit Jahr, wenn das Ende fast ein Jahr weg ist (z. B. Führungen bis Ende 2027).
 * Endet es am Bezugstag selbst: „läuft bis 17:00 Uhr“ bzw. heute „läuft heute“ (nicht „läuft bis 3. Dez“ am 3. Dezember).
 */
export function laeuftBisText(e: { ende: string; ganztaegig: boolean }, bezugTag?: string, jetzt = new Date()): string {
  const bezug = bezugTag ?? wienTag(jetzt);
  const ende = new Date(e.ende);
  if (wienTag(ende) === bezug) {
    if (!e.ganztaegig) return `läuft bis ${uhrzeit.format(ende)} Uhr`;
    if (bezug === wienTag(jetzt)) return "läuft heute";
  }
  const b = kalenderblatt(e.ende);
  // Jahr nur, wenn das Ende fast ein Jahr weg ist („bis 31. Dez 2027“) – „bis 6. Jän“ im Dezember ist auch so klar
  const weit = ende.getTime() - Date.parse(`${bezug}T12:00:00Z`) > 300 * 86_400_000;
  return `läuft bis ${b.tag}. ${b.monat}${weit ? ` ${jahrFmt.format(ende)}` : ""}`;
}

/** Ab so vielen Kalendertagen gilt eine Veranstaltung als „läuft länger“ (grüner Rand, Kalenderblatt „läuft bis“). */
export const LANG_AB_TAGEN = 4;

const tageZwischen = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T12:00:00Z`) - Date.parse(`${von}T12:00:00Z`)) / 86_400_000);

/**
 * Läuft schon länger (Ausstellung, Adventmarkt, Eislaufplatz): am Bezugstag schon begonnen, noch nicht zu Ende und
 * insgesamt mindestens {@link LANG_AB_TAGEN} Tage lang. Liefert „Läuft seit 5. Nov. · noch 18 Tage“ fürs Anzeigen.
 */
export function laengerLaufend(
  e: { beginn: string; ende: string | null },
  bezugTag?: string,
  jetzt = new Date()
): { ende: string; text: string; kurz: string } | null {
  if (!e.ende) return null;
  const bezug = bezugTag ?? wienTag(jetzt);
  const von = wienTag(new Date(e.beginn));
  const bis = wienTag(new Date(e.ende));
  if (!(von < bezug && bis >= bezug) || tageZwischen(von, bis) + 1 < LANG_AB_TAGEN) return null;
  const b = kalenderblatt(e.beginn);
  // Jahr dazu, wenn der Beginn fast ein Jahr zurückliegt („seit 1. Jän. 2026“)
  const seit = `${b.tag}. ${b.monat}${tageZwischen(von, bezug) > 300 ? ` ${jahrFmt.format(new Date(e.beginn))}` : ""}`;
  const noch = tageZwischen(bezug, bis);
  // Bei ganzjährigen Angeboten wäre „noch 380 Tage“ nur verwirrend – dort genügt „läuft bis …“ im Kalenderblatt
  const rest = noch === 0 ? " · heute letzter Tag" : noch === 1 ? " · noch bis morgen" : noch <= 60 ? ` · noch ${noch} Tage` : "";
  // Kurzform für schmale Kacheln: das Wichtigste – wie lange noch (das „bis“ steht schon im Kalenderblatt)
  const kurz = rest ? rest.slice(3).replace(/^./, (c) => c.toUpperCase()) : `Läuft seit ${seit}`;
  return { ende: e.ende, text: `Läuft seit ${seit}${rest}`, kurz };
}

type MitZeit = { beginn: string; ende: string | null };

/**
 * Reihenfolge für eine Suche „ab einem Tag“ (erster Tag des Zeitraums): nach dem ersten Tag, an dem es im Zeitraum
 * stattfindet. Am selben Tag zuerst, was dort neu beginnt (nach Uhrzeit), danach schon vorher Begonnenes –
 * kurze Feste vor ganzjährigen Angeboten (sonst stünde eine Führung „seit 1. Jänner“ ganz oben).
 */
export function nachErstemTag(ab: string): (x: MitZeit, y: MitZeit) => number {
  const start = new Map<string, string>();
  const tagVon = (e: MitZeit) => {
    let t = start.get(e.beginn);
    if (!t) start.set(e.beginn, (t = wienTag(new Date(e.beginn))));
    return t;
  };
  const dauer = (e: MitZeit) => (e.ende ? Date.parse(e.ende) - Date.parse(e.beginn) : 0);
  return (x, y) => {
    const vx = tagVon(x) < ab;
    const vy = tagVon(y) < ab;
    const tx = vx ? ab : tagVon(x);
    const ty = vy ? ab : tagVon(y);
    if (tx !== ty) return tx < ty ? -1 : 1;
    if (vx !== vy) return vx ? 1 : -1;
    return vx ? dauer(x) - dauer(y) : x.beginn.localeCompare(y.beginn);
  };
}

/** Eine Zeile „wann“ für kurze Listen: „Fr. 7. Mai · 19:00 Uhr“ – bei schon vorher Begonnenem „läuft bis 31. Dez“ */
export function wannKurz(e: MitZeit & { ganztaegig: boolean }, ab?: string, jetzt = new Date()): string {
  const bezug = ab ?? wienTag(jetzt);
  if (e.ende && wienTag(new Date(e.beginn)) < bezug && wienTag(new Date(e.ende)) >= bezug) return laeuftBisText({ ...e, ende: e.ende }, bezug, jetzt);
  return `${tagText(e.beginn, jetzt)} · ${zeitText(e)}`;
}

/** Zeitfenster für Schnellfilter. */
export function zeitfenster(art: "heute-morgen" | "wochenende" | "woche" | "monat" | "drei-monate" | "jahr", jetzt = new Date()) {
  const tag = wienTag(jetzt);
  const mitternacht = (t: string, plusTage: number) => {
    // Nach Kalendertagen weiterzählen (nicht 24-h-Schritte) – sonst verrutscht das Ende bei Sommer-/Winterzeit um 1 Stunde
    const d = new Date(`${t}T00:00:00`);
    d.setDate(d.getDate() + plusTage);
    return d;
  };
  switch (art) {
    case "heute-morgen":
      return { von: jetzt, bis: mitternacht(tag, 2) };
    case "wochenende": {
      // Freitag ab 14 Uhr bis Sonntag Nacht; am Wochenende selbst: ab jetzt
      const wt = new Date(`${tag}T12:00:00`).getDay(); // 0 = So
      const bisSonntag = wt === 0 ? 0 : 7 - wt;
      const ende = mitternacht(tag, bisSonntag + 1);
      const freitag = mitternacht(tag, wt === 0 ? -2 : 5 - wt);
      freitag.setHours(14);
      const von = jetzt > freitag ? jetzt : freitag;
      return { von, bis: ende };
    }
    case "woche":
      return { von: jetzt, bis: mitternacht(tag, 8) };
    case "monat":
      return { von: jetzt, bis: mitternacht(tag, 31) };
    case "drei-monate":
      return { von: jetzt, bis: mitternacht(tag, 92) };
    case "jahr":
      return { von: jetzt, bis: mitternacht(tag, 366) };
  }
}

const stundeFmt = fmt({ hour: "numeric", hourCycle: "h23" });

/** Aktuelle Stunde in Wien (0–23). Achtung: format() liefert „08 Uhr“, darum formatToParts. */
export function wienStunde(jetzt = new Date()): number {
  const teil = stundeFmt.formatToParts(jetzt).find((t) => t.type === "hour");
  return Number(teil?.value ?? 12);
}

export function begruessung(jetzt = new Date()): string {
  const h = wienStunde(jetzt);
  if (h < 4) return "Guten Abend";
  if (h < 11) return "Guten Morgen";
  if (h < 18) return "Servus";
  return "Guten Abend";
}

export function heuteText(jetzt = new Date()): string {
  return `${wochentagLang.format(jetzt)}, ${tagMonat.format(jetzt)}`;
}
