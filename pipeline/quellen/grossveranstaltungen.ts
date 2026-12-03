// Große, jährlich wiederkehrende Veranstaltungen – direkt von ihrer offiziellen Seite (Michi: „sukzessive alle
// Veranstaltungen mindestens einmal in Österreich abklappern … Prio 1 Österreich, danach Italien, Slowenien“).
// Die KI liest die Startseite und liefert NUR die Veranstaltung selbst (Zeitraum), keine Einzel-Acts.
// Steht noch kein neuer Termin auf der Seite, kommt einfach nichts – sobald er erscheint, ist er in der App.
// Jede Seite wurde vorher geprüft: robots.txt erlaubt das Lesen, Text ist ohne JavaScript lesbar.
// Neue Einträge: einfach unten ergänzen (Reihenfolge AT → IT → SI).
import type { KategorieId } from "../../lib/kategorien.ts";
import type { KiSeite } from "./ki-seiten.ts";

interface Gross {
  id: string;
  /** Name der Veranstaltung, wie man sie kennt */
  name: string;
  url: string;
  land: KiSeite["land"];
  region: string;
  /** Ort, falls die Seite ihn nicht klar nennt, z. B. „Faak am See, Faaker See“ */
  ort: string;
  kategorie: KategorieId;
  /** Zusätzlicher Hinweis (z. B. mehrere Ausgaben pro Jahr) */
  extra?: string;
}

function seite(g: Gross): KiSeite {
  return {
    id: `gross-${g.id}`,
    name: `${g.name} (offizielle Seite)`,
    url: g.url,
    land: g.land,
    region: g.region,
    hinweis:
      `Offizielle Seite der Großveranstaltung „${g.name}“ in ${g.ort}. ` +
      `Liefere NUR „${g.name}“ selbst: einen Eintrag pro Ausgabe mit erstem und letztem Tag (bei einem Tag nur datum_beginn). ` +
      `Keine einzelnen Acts, Künstler, Vorstellungen, Rennen oder Programmpunkte, keine anderen Veranstaltungen, keine Vorverkaufs- oder Bewerbungsfristen. ` +
      `Vergangene Ausgaben weglassen. Steht kein künftiger Termin mit Tag und Monat auf der Seite, liefere eine leere Liste. ` +
      `Ort: ${g.ort}. Kategorie: ${g.kategorie}. Titel: „${g.name}“ (mit Jahreszahl, falls die Seite sie nennt).` +
      (g.extra ? ` ${g.extra}` : ""),
  };
}

const LISTE: Gross[] = [
  // ── Kärnten ──
  { id: "musi-openair", name: "Wenn die Musi spielt", url: "https://www.musi-openair.at/", land: "AT", region: "Kärnten", ort: "Bad Kleinkirchheim", kategorie: "schlager-volksmusik", extra: "Es gibt ein Winter Open Air und ein Sommer Open Air – je ein eigener Eintrag („Wenn die Musi spielt – Winter Open Air“ / „– Sommer Open Air“). Die Generalprobe gehört zum jeweiligen Open Air." },
  { id: "bikeweek", name: "European Bike Week (Harley-Treffen)", url: "https://www.bikeweek.at/", land: "AT", region: "Kärnten", ort: "Faak am See, Faaker See", kategorie: "oldtimer-technik" },
  { id: "ironman-klagenfurt", name: "IRONMAN Kärnten-Klagenfurt", url: "https://www.ironman.com/races/im-austria", land: "AT", region: "Kärnten", ort: "Klagenfurt am Wörthersee", kategorie: "sport", extra: "Nur das Rennen in Klagenfurt, keine anderen Rennen, die auf der Seite empfohlen werden." },
  { id: "kaerntenlaeuft", name: "Kärnten Läuft", url: "https://www.kaerntenlaeuft.at/", land: "AT", region: "Kärnten", ort: "Klagenfurt und Wörthersee", kategorie: "sport" },
  { id: "pinklake", name: "Pink Lake Festival", url: "https://www.pinklake.at/", land: "AT", region: "Kärnten", ort: "Pörtschach am Wörthersee", kategorie: "festival" },
  { id: "acoustic-lakeside", name: "Acoustic Lakeside Festival", url: "https://www.acousticlakeside.com/", land: "AT", region: "Kärnten", ort: "Sonnegger See, Sittersdorf", kategorie: "festival" },
  { id: "carinthischer-sommer", name: "Carinthischer Sommer", url: "https://www.carinthischersommer.at/", land: "AT", region: "Kärnten", ort: "Ossiach und Villach", kategorie: "klassik-konzert" },
  { id: "musikwochen-millstatt", name: "Musikwochen Millstatt", url: "https://www.musikwochen.com/", land: "AT", region: "Kärnten", ort: "Millstatt am See", kategorie: "klassik-konzert", extra: "Ein Eintrag für die ganze Konzertsaison (erstes bis letztes Konzert)." },
  { id: "komoedienspiele-porcia", name: "Komödienspiele Porcia", url: "https://www.ensemble-porcia.at/produktionen/", land: "AT", region: "Kärnten", ort: "Schloss Porcia, Spittal an der Drau", kategorie: "klassik-kultur", extra: "Hier ausnahmsweise je Stück einen Eintrag mit erster und letzter Vorstellung (Titel: „Komödienspiele Porcia: <Stück>“). Nur Stücke im Schloss Porcia." },
  // ── Steiermark ──
  { id: "nightrace", name: "The Nightrace Schladming", url: "https://www.thenightrace.at/", land: "AT", region: "Steiermark", ort: "Planai-Stadion, Schladming", kategorie: "sport" },
  { id: "redbullring", name: "Red Bull Ring – Großveranstaltungen", url: "https://www.redbullring.com/de/events/", land: "AT", region: "Steiermark", ort: "Red Bull Ring, Spielberg", kategorie: "sport", extra: "Hier ausnahmsweise mehrere Einträge: NUR die großen Rennen und Shows (Formel 1, MotoGP, DTM, große Konzerte, AIRPOWER) mit ihrem Namen als Titel. Keine Fahrtrainings, Fahrerlebnisse, Track Days, Führungen oder Gutscheine." },
  { id: "narzissenfest", name: "Narzissenfest", url: "https://www.narzissenfest.at/", land: "AT", region: "Steiermark", ort: "Bad Aussee, Ausseerland", kategorie: "feste-brauchtum" },
  { id: "lastrada", name: "La Strada Graz", url: "https://lastrada.at/", land: "AT", region: "Steiermark", ort: "Graz", kategorie: "klassik-kultur" },
  { id: "steirischer-herbst", name: "steirischer herbst", url: "https://www.steirischerherbst.at/", land: "AT", region: "Steiermark", ort: "Graz", kategorie: "klassik-kultur" },
  // ── Salzburg ──
  { id: "salzburger-festspiele", name: "Salzburger Festspiele", url: "https://www.salzburgerfestspiele.at/", land: "AT", region: "Salzburg", ort: "Salzburg", kategorie: "klassik-konzert", extra: "Sommerfestspiele, Pfingstfestspiele und Osterfestspiele je als eigener Eintrag, falls genannt." },
  { id: "vierschanzen-bischofshofen", name: "Vierschanzentournee Bischofshofen", url: "https://www.vierschanzentournee.com/en/bischofshofen/", land: "AT", region: "Salzburg", ort: "Paul-Außerleitner-Schanze, Bischofshofen", kategorie: "sport", extra: "Qualifikation und Springen zusammen als ein Eintrag. Titel auf Deutsch („Vierschanzentournee Bischofshofen“)." },
  { id: "jazz-saalfelden", name: "Jazzfestival Saalfelden", url: "https://www.jazzsaalfelden.com/", land: "AT", region: "Salzburg", ort: "Saalfelden", kategorie: "jazz-blues", extra: "Auch das Winterfestival („3 Tage Jazz“) als eigener Eintrag, falls genannt." },
  // ── Tirol ──
  { id: "hahnenkamm", name: "Hahnenkamm-Rennen", url: "https://hahnenkamm.com/", land: "AT", region: "Tirol", ort: "Streif, Kitzbühel", kategorie: "sport", extra: "Alle Rennen eines Winters zusammen als ein Eintrag." },
  { id: "vierschanzen-innsbruck", name: "Vierschanzentournee Innsbruck (Bergisel)", url: "https://www.vierschanzentourneeinnsbruck.com/", land: "AT", region: "Tirol", ort: "Bergisel-Schanze, Innsbruck", kategorie: "sport" },
  { id: "kufstein-unlimited", name: "Kufstein unlimited", url: "https://www.kufstein-unlimited.at/", land: "AT", region: "Tirol", ort: "Kufstein", kategorie: "festival" },
  { id: "gauderfest", name: "Gauder Fest", url: "https://www.gauderfest.at/", land: "AT", region: "Tirol", ort: "Zell am Ziller", kategorie: "feste-brauchtum" },
  // ── Wien ──
  { id: "opernball", name: "Wiener Opernball", url: "https://www.wiener-staatsoper.at/opernball/", land: "AT", region: "Wien", ort: "Wiener Staatsoper, Wien", kategorie: "klassik-kultur" },
  { id: "eistraum", name: "Wiener Eistraum", url: "https://www.wienereistraum.com/", land: "AT", region: "Wien", ort: "Rathausplatz, Wien", kategorie: "familie-kinder" },
  { id: "vienna-marathon", name: "Vienna City Marathon", url: "https://www.vienna-marathon.com/", land: "AT", region: "Wien", ort: "Wien", kategorie: "sport" },
  { id: "festwochen", name: "Wiener Festwochen", url: "https://www.festwochen.at/", land: "AT", region: "Wien", ort: "Wien", kategorie: "klassik-kultur" },
  // ── Niederösterreich ──
  { id: "frequency", name: "FM4 Frequency Festival", url: "https://www.frequency.at/", land: "AT", region: "Niederösterreich", ort: "Green Park, St. Pölten", kategorie: "festival" },
  // ── Oberösterreich ──
  { id: "ars-electronica", name: "Ars Electronica Festival", url: "https://ars.electronica.art/festival/", land: "AT", region: "Oberösterreich", ort: "Linz", kategorie: "klassik-kultur" },
  { id: "klangwolke", name: "Linzer Klangwolke", url: "https://www.klangwolke.at/", land: "AT", region: "Oberösterreich", ort: "Donaupark, Linz", kategorie: "klassik-kultur", extra: "Visualisierte Klangwolke, Klassische Klangwolke und Kinderklangwolke je als eigener Eintrag, falls ein Datum genannt ist." },
  // ── Burgenland ──
  { id: "oper-steinbruch", name: "Oper im Steinbruch St. Margarethen", url: "https://www.operimsteinbruch.at/", land: "AT", region: "Burgenland", ort: "Römersteinbruch, St. Margarethen im Burgenland", kategorie: "klassik-konzert", extra: "Titel: „Oper im Steinbruch: <Werk>“, ein Eintrag für die ganze Spielzeit." },
  // ── Vorarlberg ──
  { id: "bregenzer-festspiele", name: "Bregenzer Festspiele", url: "https://bregenzerfestspiele.com/de", land: "AT", region: "Vorarlberg", ort: "Seebühne, Bregenz", kategorie: "klassik-konzert" },

  // ── Italien (Friaul-Julisch Venetien) ──
  { id: "mittelfest", name: "Mittelfest", url: "https://www.mittelfest.org/", land: "IT", region: "Friaul-Julisch Venetien", ort: "Cividale del Friuli", kategorie: "klassik-kultur", extra: "Mittelyoung (Mai) als eigener Eintrag, falls genannt." },
  { id: "barcolana", name: "Barcolana", url: "https://www.barcolana.it/", land: "IT", region: "Friaul-Julisch Venetien", ort: "Trieste (Triest)", kategorie: "sport", extra: "Segelregatta mit großem Rahmenprogramm in Triest. Titel auf Deutsch: „Barcolana – Segelregatta in Triest“." },
  { id: "no-borders", name: "No Borders Music Festival", url: "https://www.nobordersmusicfestival.com/", land: "IT", region: "Friaul-Julisch Venetien", ort: "Tarvisio (Tarvis)", kategorie: "festival" },
  { id: "pordenonelegge", name: "pordenonelegge", url: "https://www.pordenonelegge.it/", land: "IT", region: "Friaul-Julisch Venetien", ort: "Pordenone", kategorie: "klassik-kultur", extra: "Literaturfestival." },
  { id: "gusti-di-frontiera", name: "Gusti di Frontiera", url: "https://www.gustidifrontiera.it/", land: "IT", region: "Friaul-Julisch Venetien", ort: "Gorizia (Görz)", kategorie: "kulinarik-wein", extra: "Großes Genuss- und Straßenfest." },

  // ── Slowenien ──
  { id: "kurentovanje", name: "Kurentovanje", url: "https://kurentovanje.net/", land: "SI", region: "Untersteiermark", ort: "Ptuj (Pettau)", kategorie: "feste-brauchtum", extra: "Größter Fasching Sloweniens mit den Kurenti." },
  { id: "festival-lent", name: "Festival Lent", url: "https://festival-lent.si/", land: "SI", region: "Untersteiermark", ort: "Maribor (Marburg an der Drau)", kategorie: "festival" },
  { id: "ljubljana-festival", name: "Ljubljana Festival", url: "https://ljubljanafestival.si/", land: "SI", region: "Zentralslowenien", ort: "Ljubljana (Laibach)", kategorie: "klassik-konzert", extra: "Nur das Sommerfestival (Juli/August) als ein Eintrag, nicht die einzelnen Winterkonzerte." },
];

export const GROSSVERANSTALTUNGEN: KiSeite[] = LISTE.map(seite);
