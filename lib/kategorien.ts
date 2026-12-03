// Kategorien von „Wo is wos los?“ – gemeinsam genutzt von App und Event-Sammler.

export const KATEGORIEN = [
  { id: "messen-maerkte", name: "Messen & Märkte", farbe: "#0B6E78" },
  // ── Musik & Konzerte (in der App eine Gruppe; die Unterarten erscheinen je nachdem, was gefunden wurde) ──
  { id: "schlager-volksmusik", name: "Schlager & Volksmusik", farbe: "#C2410C" },
  { id: "pop-rock-party", name: "Pop & Rock", farbe: "#7C3AED" },
  { id: "elektronik-dj", name: "DJ, Electronic & Party", farbe: "#C026D3" },
  { id: "klassik-konzert", name: "Klassik & Chor", farbe: "#A16207" },
  { id: "jazz-blues", name: "Jazz, Blues & Soul", farbe: "#155E75" },
  { id: "festival", name: "Festivals", farbe: "#E11D48" },
  { id: "konzert", name: "Weitere Konzerte", farbe: "#4338CA" },
  // ──
  { id: "feste-brauchtum", name: "Feste, Kirchtage & Brauchtum", farbe: "#3F6B4E" },
  { id: "kulinarik-wein", name: "Kulinarik & Wein", farbe: "#9F1239" },
  { id: "advent", name: "Advent & Weihnachtsmärkte", farbe: "#B45309" },
  { id: "klassik-kultur", name: "Theater, Kabarett & Kultur", farbe: "#1D4ED8" },
  { id: "sport", name: "Sport", farbe: "#0F766E" },
  { id: "familie-kinder", name: "Familie & Kinder", farbe: "#DB2777" },
  { id: "oldtimer-technik", name: "Oldtimer & Technik", farbe: "#475569" },
  { id: "natur-ausfluege", name: "Natur & Ausflüge", farbe: "#65A30D" },
  { id: "sonstiges", name: "Sonstiges", farbe: "#6B7A80" },
] as const;

export type KategorieId = (typeof KATEGORIEN)[number]["id"];

/** Die Musik-Unterarten – in Suche, Einstellungen und Karte als Gruppe „Musik & Konzerte“ zusammengefasst. */
export const MUSIK_IDS: KategorieId[] = [
  "schlager-volksmusik",
  "pop-rock-party",
  "elektronik-dj",
  "klassik-konzert",
  "jazz-blues",
  "festival",
  "konzert",
];
export const MUSIK_GRUPPE = { name: "Musik & Konzerte", farbe: "#C2410C" };
export const istMusik = (id: string) => (MUSIK_IDS as string[]).includes(id);

/** Papas Lieblingsthemen (Grill-Me-Runde): bekommen Vorrang bei „Für dich“. */
export const STANDARD_INTERESSEN: KategorieId[] = [
  "messen-maerkte",
  "schlager-volksmusik",
  "feste-brauchtum",
  "kulinarik-wein",
];

// Musikrichtungen (Kleinschreibung). „Pop-up“ (Markt) ist kein Pop, „Elektroauto“ kein Electronic.
const SCHLAGER =
  /schlager|volksmusik|volkstüml|oberkrainer|musikanten|musikantenstadl|blasmusik|blasorchester|trachtenkapelle|zither|harmonika|alpenrock|kastelruther|amigos|narodnozabav|narodno-zabav|ansambel|ansambla|musikkapelle|böhmische|stimmungsmusik|frühschoppen|dämmerschoppen|jodl|volkstanz/;
const POP_ROCK =
  /\brock|\bpop\b(?!-?up|[- ]?art)|popmusik|austropop|\bmetal|\bpunk|\bindie\b|grunge|coverband|cover-band|tribute|liveband|live-band|rock'?n'?roll|rockabilly|singer-?songwriter|liedermacher|unplugged|\bhip-?hop|\brap\b|\breggae|\bska\b/;
const ELEKTRO =
  /\bdj\b|\bdjs\b|\bdj-|deejay|disco(?!ver)|clubbing|clubnacht|club night|techno|\bhouse\b(?! of)|\bedm\b|\brave\b|electro|elektronisch|electronic|trance|drum ?(?:&|and|n|'n'?) ?bass|\bdnb\b|hardstyle|hard dance|psytrance/;
const PARTY = /party\b|partys\b|partynacht|afterparty|after-party|apr[eè]s-?ski|\bü ?\d\d\b/;
const KLASSIK =
  /klassik|klassisch|orchester|kammermusik|symphon|sinfon|philharmon|streichquartett|streichtrio|quartett|\boper\b|operette|opernabend|operngala|klavierabend|klavier|orgel|kantate|requiem|oratorium|messias|liederabend|chor(?!izo|eo)|chöre|kirchenkonzert|cembalo|violin|cello|mozart|beethoven|haydn|schubert|brahms|vivaldi|händel/;
const JAZZ = /jazz|blues|\bsoul\b|\bswing\b|gospel|\bfunk\b|big ?band|dixieland|bossa/;
const KONZERT =
  /konzert|liveact|live-?act|live-?auftritt|live on stage|in concert|\bgig\b|\bband\b|musikabend|livemusik|live-?musik|live music|sängerin|\bsänger\b|chanson/;
const FESTIVAL = /festival|open ?air|openair/;
const KEIN_MUSIKFESTIVAL =
  /(film|kino|theater|kinder|kulinar|wein|bier|genuss|literatur|lese|kunst|knödel|kürbis|kastanien|ballon|drachen|sport|yoga|street ?food|food|licht|lichter|laternen|tanz|zauber|comedy|kabarett|wissenschaft|science)[- ]?festival|festival-?(?:sound|feeling|stimmung|atmosph)|open-?air-?kino/;
const THEATER =
  /theater|kabarett|lesung|ausstellung|museum|musical|comedy|kleinkunst|vernissage|\bkino\b|\bfilm|ballett|poetry|slam|variet[eé]|impro|puppen|marionett|schauspiel/;

/** Stichwörter im Titel/Text → zusätzliche Kategorien (Kleinschreibung, ohne Umlaut-Sonderfälle). */
const STICHWOERTER: [RegExp, KategorieId][] = [
  [/advent|christkind|weihnacht|krampus|nikolo|nikolaus|perchten|adventmarkt|punsch/, "advent"],
  [/kirchtag|kirchtog|zeltfest|feuerwehrfest|dorffest|sommerfest|seefest|brauchtum|trachten|fasching|maibaum|almabtrieb|erntedank|bauernherbst|fest\b|(?<!fuß|hand|volley|basket|feder|faust)ball\b|kränzchen|sternsing|maskenumzug|umzug|\bsagra\b|\bsagre\b|kirchweih|kurent|\bpust\b/, "feste-brauchtum"],
  [SCHLAGER, "schlager-volksmusik"],
  [/wein|martini|kulinari|genuss|kastanie|bauernmarkt|schnaps|bier|brot|käse|kas |reindling|kasnud|verkostung|tasting|degustation|knödel/, "kulinarik-wein"],
  [/messe|flohmarkt|markt|basar|börse|bazar/, "messen-maerkte"],
  [/oldtimer|traktor|classic cars|auto&bike|motorrad|technik/, "oldtimer-technik"],
  [POP_ROCK, "pop-rock-party"],
  [ELEKTRO, "elektronik-dj"],
  [KLASSIK, "klassik-konzert"],
  [JAZZ, "jazz-blues"],
  [THEATER, "klassik-kultur"],
  [/kinder|familie|baby|\bjugend|kasperl|zirkus|vergnügungspark|gaudepark|frühlingsfest/, "familie-kinder"],
  [/\blauf\b|(stadt|silvester|volks|berg|nacht|benefiz|charity|oster|kinder|staffel|crosscountry|trail)lauf|marathon|turnier|radrennen|skirennen|eishockey|fußball|triathlon|\bski\b|eislaufen|weltcup|world cup|\bcup\b|\brace\b|rennen\b|skimarathon|rodel/, "sport"],
  [/wanderung|(natur|wald|kräuter|wild|see|berg)führung|naturpark|\balm\b|almwanderung|ausflug|schneeschuh/, "natur-ausfluege"],
];

/** Genaue Musikrichtungen (ohne „Festivals“ und „Weitere Konzerte“) */
const GENRES: KategorieId[] = ["schlager-volksmusik", "pop-rock-party", "elektronik-dj", "klassik-konzert", "jazz-blues"];

export function kategorienAusText(text: string): KategorieId[] {
  const t = text.toLowerCase();
  const gefunden = new Set<KategorieId>();
  for (const [muster, kat] of STICHWOERTER) if (muster.test(t)) gefunden.add(kat);
  // „Messe“ kann auch ein Gottesdienst sein (Rorate-Messe, Bergmesse …)
  const gottesdienst = /rorate|gottesdienst|hl\. messe|heilige messe|feldmesse|bergmesse|almmesse|waldmesse|seemesse|pfarr|kirche|andacht/.test(t);
  if (gottesdienst && !/markt|basar|börse|bazar|fachmesse|freizeitmesse|herbstmesse/.test(t)) gefunden.delete("messen-maerkte");
  // „Party“ allein: Schlagerparty bleibt Schlager, sonst DJ & Party
  if (!gefunden.has("schlager-volksmusik") && PARTY.test(t)) gefunden.add("elektronik-dj");
  // Musikfestival (nicht Film-, Knödel- oder Kinderfestival)
  if (FESTIVAL.test(t) && !KEIN_MUSIKFESTIVAL.test(t) && !/\bfilms?\b|\bkino/.test(t)) gefunden.add("festival");
  // „Orgel“ oder „Chor“ in einer Schlager-/Rock-Beschreibung macht noch kein Klassik-Konzert
  if (
    gefunden.has("klassik-konzert") &&
    (gefunden.has("schlager-volksmusik") || gefunden.has("pop-rock-party") || gefunden.has("elektronik-dj")) &&
    !/orchester|philharmon|symphon|sinfon|kammermusik|\boper\b|klassik/.test(t)
  ) {
    gefunden.delete("klassik-konzert");
  }
  // Konzert ohne erkennbare Richtung → „Weitere Konzerte“ (nicht bei Kabarett/Theater ohne das Wort „Konzert“, nicht bei Festivals)
  if (!GENRES.some((g) => gefunden.has(g)) && !gefunden.has("festival") && KONZERT.test(t) && (!gefunden.has("klassik-kultur") || /konzert/.test(t))) {
    gefunden.add("konzert");
  }
  // Adventmärkte gehören zu „Advent“, nicht zusätzlich zu „Messen & Märkte“
  if (gefunden.has("advent") && !/messe|flohmarkt|bauernmarkt/.test(t)) gefunden.delete("messen-maerkte");
  return [...gefunden];
}

/**
 * Kategorien einer Quelle verfeinern (vor dem Speichern, für ALLE Quellen und die KI):
 * grobe Rubriken wie „Konzert, Bühne & Kino“ (→ klassik-kultur) oder das frühere „Pop, Rock & Party“ werden zur
 * passenden Musikrichtung. Reihenfolge bleibt – die erste ist die Hauptkategorie (Farbe, Symbol).
 */
export function kategorienVerfeinern(liste: readonly string[], text: string): KategorieId[] {
  const t = text.toLowerCase();
  const gueltig = new Set<string>(KATEGORIEN.map((k) => k.id));
  let erg = [...new Set([...liste.filter((k) => gueltig.has(k)), ...kategorienAusText(text)])] as KategorieId[];
  const hat = (k: KategorieId) => erg.includes(k);
  const musik = () => erg.some((k) => istMusik(k));
  const ersetze = (alt: KategorieId, neu: KategorieId | null) => {
    erg = erg.flatMap((k) => (k === alt ? (neu && !erg.includes(neu) ? [neu] : []) : [k]));
  };

  // Rubrik „Kultur/Bühne“ ohne Theater-Wörter, aber mit Musik → Musik statt Theater
  if (hat("klassik-kultur") && !THEATER.test(t) && (musik() || KONZERT.test(t))) {
    ersetze("klassik-kultur", musik() ? null : "konzert");
  }
  // Früheres „Pop, Rock & Party“ ohne Rock/Pop im Text, aber mit DJ/Party → „DJ, Electronic & Party“ (Schlagerparty → nur Schlager)
  if (hat("pop-rock-party") && !POP_ROCK.test(t) && (ELEKTRO.test(t) || PARTY.test(t) || hat("elektronik-dj") || hat("schlager-volksmusik"))) {
    ersetze("pop-rock-party", hat("schlager-volksmusik") && !ELEKTRO.test(t) ? null : "elektronik-dj");
  }
  // Genaue Richtung (oder Festival) bekannt → „Weitere Konzerte“ fällt weg
  if (GENRES.some((g) => erg.includes(g)) || erg.includes("festival")) erg = erg.filter((k) => k !== "konzert");
  if (erg.length > 1) erg = erg.filter((k) => k !== "sonstiges");
  return erg.length ? erg : ["sonstiges"];
}

/** Freiluft-Hinweis aus dem Text (für die Wetteranzeige). null = unbekannt. */
export function freiluftAusText(text: string): boolean | null {
  const t = text.toLowerCase();
  if (/open air|open-air|zeltfest|kirchtag|seefest|almfest|im freien|freiluft|bauernmarkt|wanderung|lauf|marathon|platzkonzert|adventmarkt|christkindlmarkt|flohmarkt/.test(t)) return true;
  if (/halle|saal|kirche|theater|kino|museum|messe|stadtsaal|kulturhaus|gasthaus|gasthof/.test(t)) return false;
  return null;
}
