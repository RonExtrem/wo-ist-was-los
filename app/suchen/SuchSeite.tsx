"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Globe,
  LayoutGrid,
  LoaderCircle,
  MapPin,
  MoveHorizontal,
  Pencil,
  RotateCcw,
  Shapes,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { useEvents } from "@/lib/client/use-events";
import { useStunde } from "@/lib/client/use-stunde";
import { aufStunde, useZahlen } from "@/lib/client/use-zahlen";
import { ANSICHTEN, AnsichtWahl, EventListe } from "@/components/EventListe";
import { StartpunktWahl } from "@/components/StartpunktWahl";
import { SuchFeld } from "@/components/SuchFeld";
import { ThemenWahl } from "@/components/ThemenWahl";
import { UntenBlatt } from "@/components/UntenBlatt";
import { KATEGORIEN, MUSIK_GRUPPE, MUSIK_IDS, istMusik } from "@/lib/kategorien";
import { LAENDER, type EventKurz } from "@/lib/event-typ";
import { REGIONEN, landVonRegion } from "@/lib/regionen";
import { laeuftGerade, tagUeberschrift, wienTag, zeitfenster } from "@/lib/datum";
import { termineZusammenfassenInReihenfolge } from "@/lib/client/termine-gruppieren";

const ZEITEN = [
  { id: "heute-morgen", text: "Heute & morgen" },
  { id: "wochenende", text: "Wochenende" },
  { id: "woche", text: "7 Tage" },
  { id: "monat", text: "30 Tage" },
  { id: "drei-monate", text: "3 Monate" },
  { id: "jahr", text: "1 Jahr" },
] as const;
type ZeitId = (typeof ZEITEN)[number]["id"];
// „5“ = „Nur im Ort“: was in Klagenfurt, Villach … selbst los ist (Ort oben unter „Wo?“ wählen)
const UMKREISE = ["5", "10", "25", "50", "75", "100", "150", "alle"] as const;
/** Bei „Nach Entfernung“: Liste in Entfernungs-Abschnitte teilen statt nach Tagen */
const ABSTAENDE = [
  { bis: 5, titel: "Bis 5 km" },
  { bis: 10, titel: "5 bis 10 km" },
  { bis: 25, titel: "10 bis 25 km" },
  { bis: 50, titel: "25 bis 50 km" },
  { bis: 100, titel: "50 bis 100 km" },
  { bis: Infinity, titel: "Über 100 km" },
];
/** Höchstens so viele Veranstaltungen in der Liste (darüber: Hinweis zum Eingrenzen) */
const MAX_LISTE = 500;
/** Diese Angaben in der Adresse setzt „Zurücksetzen“ zurück */
const FILTER_PARAMETER = ["kat", "land", "region", "gratis", "radius", "zeit"];

/** Die Bereiche im Fenster „Deine Suche“ – Farben wie bei den Kacheln */
type AbschnittId = "wo" | "wann" | "weit" | "was" | "darstellung";
const FARBE: Record<AbschnittId, string> = {
  wo: "var(--see)",
  wann: "var(--abendsonne)",
  weit: "var(--laerche)",
  was: "#7C3AED",
  darstellung: "var(--gedaempft)",
};

/** Kleine Zahl im Knopf (wie viele Veranstaltungen) – 0 bleibt sichtbar, aber blass */
function Zahl({ n, an }: { n: number | undefined; an: boolean }) {
  if (n == null) return null;
  return (
    <span className={`text-[0.85rem] font-bold tabular-nums ${an ? "text-white/85" : n === 0 ? "text-gedaempft/60" : "text-gedaempft"}`}>
      {n.toLocaleString("de-AT")}
    </span>
  );
}

function Chip({ an, onClick, children }: { an: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={an}
      className={`flex min-h-12 items-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${
        an ? "bg-see text-white shadow" : "bg-flaeche text-foreground ring-1 ring-linie hover:bg-see-zart"
      }`}
    >
      {an && <Check aria-hidden className="-ml-1 h-4 w-4" />}
      {children}
    </button>
  );
}

/** Schalter-Zeile (an/aus) – z. B. „Nur gratis“, „Mehrere Termine zusammenfassen“ */
function Schalter({
  an,
  onClick,
  icon: Icon,
  farbe,
  text,
  unten,
}: {
  an: boolean;
  onClick: () => void;
  icon: typeof MapPin;
  farbe: string;
  text: string;
  unten?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={an}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-flaeche-2 px-3 text-left ring-1 ring-linie"
    >
      <Icon aria-hidden className="h-5 w-5 shrink-0" style={{ color: farbe }} />
      <span className="min-w-0 flex-1 text-[0.95rem] font-semibold">
        {text}
        {unten && <span className="block text-[0.85rem] font-normal text-gedaempft">{unten}</span>}
      </span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${an ? "bg-see" : "bg-linie"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${an ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}

/** Eine der vier Kacheln „Wo? · Wann? · Wie weit? · Was?“ – zeigt die aktuelle Wahl, Antippen öffnet „Deine Suche“ */
function Kachel({
  onClick,
  icon: Icon,
  farbe,
  frage,
  wert,
  tour,
}: {
  onClick: () => void;
  icon: typeof MapPin;
  farbe: string;
  frage: string;
  wert: string;
  tour?: string;
}) {
  return (
    <button
      type="button"
      data-tour={tour}
      onClick={onClick}
      aria-haspopup="dialog"
      className="flex min-h-[4.25rem] flex-col justify-between gap-0.5 rounded-3xl px-3 py-2.5 text-left shadow-sm ring-1 ring-linie transition-transform active:scale-[0.98]"
      style={{ background: `linear-gradient(150deg, color-mix(in oklab, ${farbe} 10%, var(--flaeche)) 0%, var(--flaeche) 70%)` }}
    >
      <span className="flex items-center gap-1.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: farbe }}>
          <Icon aria-hidden className="h-[0.95rem] w-[0.95rem]" />
        </span>
        <span className="min-w-0 flex-1 whitespace-nowrap text-[0.9rem] font-bold" style={{ color: farbe }}>
          {frage}
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-gedaempft" />
      </span>
      <span className="line-clamp-2 text-[1rem] font-semibold leading-snug [overflow-wrap:anywhere]">{wert}</span>
    </button>
  );
}

/** Ein aufklappbarer Bereich im Fenster „Deine Suche“: Kopf zeigt Frage + aktuelle Wahl, nur einer ist offen */
function Abschnitt({
  id,
  offen,
  umklappen,
  icon: Icon,
  frage,
  wert,
  children,
}: {
  id: AbschnittId;
  offen: boolean;
  umklappen: () => void;
  icon: typeof MapPin;
  frage: string;
  wert: string;
  children: React.ReactNode;
}) {
  const farbe = FARBE[id];
  return (
    <section data-abschnitt={id} className="border-b border-linie last:border-b-0">
      <button type="button" aria-expanded={offen} onClick={umklappen} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm" style={{ background: farbe }}>
          <Icon aria-hidden className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9rem] font-bold leading-tight" style={{ color: farbe }}>
            {frage}
          </span>
          <span className="block text-[1.05rem] font-semibold leading-snug [overflow-wrap:anywhere]">{wert}</span>
        </span>
        <ChevronDown aria-hidden className={`h-6 w-6 shrink-0 text-gedaempft transition-transform ${offen ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {offen && (
          <motion.div
            key="inhalt"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18 }}
            className="pb-4"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export function SuchSeite() {
  const { bereit, startpunkt, einstellungen, setzeEinstellungen } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const pfad = usePathname();

  // Fenster „Deine Suche“: welcher Bereich offen ist (immer nur einer) und welches Land die Bundesländer zeigt
  const [fenster, setFenster] = useState(false);
  const [abschnitt, setAbschnitt] = useState<AbschnittId | null>(null);
  const [landAuf, setLandAuf] = useState<string | null>(null);
  const inhalt = useRef<HTMLDivElement>(null);

  // Filter stehen in der Adresse → „Alle“-Links der Startseite funktionieren, Zurück-Knopf auch
  const zeit = (ZEITEN.find((z) => z.id === params.get("zeit"))?.id ?? "monat") as ZeitId;
  const radius = (params.get("radius") ?? String(einstellungen.umkreisKm)) as string;
  const katText = params.get("kat") ?? "";
  const landText = params.get("land") ?? "";
  const regionText = params.get("region") ?? "";
  const kat = useMemo(() => katText.split(",").filter(Boolean), [katText]);
  const land = useMemo(() => landText.split(",").filter(Boolean), [landText]);
  const region = useMemo(() => regionText.split(",").filter(Boolean), [regionText]);
  const gratis = params.get("gratis") === "1";
  const q = params.get("q") ?? "";
  const neu = Number(params.get("neu")) || 0;
  // Standard: nächste zuerst (Michi: „die am nächsten bei mir zuerst“), umschaltbar auf Datum
  const sort: "naehe" | "datum" = params.get("sort") === "datum" ? "datum" : "naehe";

  const setze = (aenderung: Record<string, string | null>) => {
    // Aktuelle Adresse als Basis – so gehen schnelle Tipps hintereinander nicht verloren
    const neu = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(aenderung)) {
      if (v == null || v === "") neu.delete(k);
      else neu.set(k, v);
    }
    router.replace(`${pfad}?${neu}`, { scroll: false });
  };
  /** Liste aus der aktuellen Adresse (nicht aus dem letzten Zeichnen – schnelle Tipps hintereinander) */
  const ausAdresse = (feld: string) => (new URLSearchParams(window.location.search).get(feld) ?? "").split(",").filter(Boolean);

  const stunde = useStunde(); // rechnet den Zeitraum neu, wenn die App über Nacht offen blieb
  const abfrage = useMemo(() => {
    if (!bereit || !stunde) return null;
    const { von, bis } = zeitfenster(zeit);
    return {
      lat: startpunkt.lat,
      lng: startpunkt.lng,
      radius: radius === "alle" ? ("alle" as const) : Number(radius) || 50,
      von,
      bis,
      kat,
      land,
      region,
      gratis,
      q,
      neu,
      max: MAX_LISTE,
      sort,
    };
  }, [bereit, stunde, startpunkt.lat, startpunkt.lng, zeit, radius, kat, land, region, gratis, q, neu, sort]);
  const { events, fehler, laedt } = useEvents(abfrage);

  // Zahlen pro Land und Bundesland – ganzes Land/Bundesland (die ersetzen den Umkreis), nur wenn „Wie weit?“ offen ist.
  // Auf die Stunde gerundet, sonst springen die Knöpfe bei jedem Antippen.
  const z = useZahlen(
    fenster && abschnitt === "weit" && abfrage
      ? {
          von: aufStunde(abfrage.von),
          bis: aufStunde(abfrage.bis),
          kat: kat.join(","),
          gratis: gratis ? "1" : "",
          q,
          neu: neu ? String(neu) : "",
        }
      : null
  );

  // Treffer pro Thema (mit allen übrigen Filtern) – nur wenn „Was?“ offen ist
  const themenZahlen = useZahlen(
    fenster && abschnitt === "was" && abfrage
      ? {
          lat: String(abfrage.lat),
          lng: String(abfrage.lng),
          radius: String(abfrage.radius),
          von: aufStunde(abfrage.von),
          bis: aufStunde(abfrage.bis),
          land: land.join(","),
          region: region.join(","),
          gratis: gratis ? "1" : "",
          q,
          neu: neu ? String(neu) : "",
        }
      : null,
    "/api/kategorien"
  );

  // ── Land & Bundesland (ersetzen den Umkreis, wie bei Willhaben) ──
  // Ein Bundesland braucht sein Land in „land“ – sonst kämen die anderen Länder ungefiltert mit (siehe events-server)
  const ganzesLandUmschalten = (l: string) => {
    const laender = ausAdresse("land");
    const regionen = ausAdresse("region");
    const eigene = regionen.filter((r) => landVonRegion(r) === l);
    if (laender.includes(l) && eigene.length === 0) {
      const rest = laender.filter((x) => x !== l);
      setze({ land: rest.join(",") || null, radius: rest.length || regionen.length ? "alle" : null });
    } else {
      setze({ land: [...new Set([...laender, l])].join(","), region: regionen.filter((r) => landVonRegion(r) !== l).join(",") || null, radius: "alle" });
    }
  };
  const regionUmschalten = (id: string) => {
    const l = landVonRegion(id);
    if (!l) return;
    let laender = ausAdresse("land");
    let regionen = ausAdresse("region");
    if (regionen.includes(id)) {
      regionen = regionen.filter((x) => x !== id);
      // Letztes Bundesland dieses Landes abgewählt → Land auch weg
      if (!regionen.some((r) => landVonRegion(r) === l)) laender = laender.filter((x) => x !== l);
    } else {
      regionen = [...regionen, id];
      if (!laender.includes(l)) laender = [...laender, l];
    }
    setze({ region: regionen.join(",") || null, land: laender.join(",") || null, radius: regionen.length || laender.length ? "alle" : null });
  };

  // Fenster öffnen – direkt beim angetippten Bereich; bei „Wie weit?“ ist das gewählte Land gleich aufgeklappt
  const erstesLand = landVonRegion(region[0] ?? "") ?? land.find((l) => REGIONEN[l]) ?? null;
  const oeffnen = (a: AbschnittId | null) => {
    setAbschnitt(a);
    if (a === "weit") setLandAuf(erstesLand);
    setFenster(true);
  };
  const umklappen = (a: AbschnittId) => {
    if (a === "weit" && abschnitt !== "weit") setLandAuf(erstesLand);
    setAbschnitt((o) => (o === a ? null : a));
  };
  // Geöffneten Bereich im Fenster nach oben holen, wenn er zu weit unten (oder schon oben weg) ist –
  // nur das Fenster scrollt, nie die Seite. Steht er weit genug oben, bleiben die anderen Bereiche darüber sichtbar.
  useEffect(() => {
    if (!fenster || !abschnitt) return;
    const t = requestAnimationFrame(() => {
      const box = inhalt.current;
      const el = box?.querySelector(`[data-abschnitt="${abschnitt}"]`);
      if (!box || !el) return;
      const abstand = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      if (abstand < -4 || abstand > box.clientHeight * 0.45) box.scrollTo({ top: box.scrollTop + abstand, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(t);
  }, [fenster, abschnitt]);

  // Gleiche Veranstaltung an mehreren Tagen → eine Karte mit „+N weitere Termine“ (abschaltbar)
  const zusammenfassen = einstellungen.termineZusammenfassen !== false;
  const { liste: sichtbar, weitere } = useMemo(() => {
    if (!events) return { liste: [] as EventKurz[], weitere: new Map<string, EventKurz[]>() };
    if (!zusammenfassen) return { liste: events, weitere: new Map<string, EventKurz[]>() };
    // Reihenfolge der Serverliste beibehalten (bei „Nach Entfernung“ = Entfernung), sichtbar bleibt der nächste Termin
    return termineZusammenfassenInReihenfolge(events);
  }, [events, zusammenfassen]);

  // Nach Tagen gruppieren; laufende mehrtägige Events kommen oben in „Läuft gerade“.
  // Bei „Nach Entfernung“ stattdessen nach Entfernung – innerhalb eines Abschnitts aber nach Datum (Michis Wunsch).
  const gruppen = useMemo(() => {
    if (!events) return [];
    if (sort === "naehe") {
      const abschnitte = ABSTAENDE.map((a) => ({ titel: a.titel, events: [] as EventKurz[] }));
      for (const e of sichtbar) {
        const km = e.entfernungKm ?? Infinity;
        abschnitte[ABSTAENDE.findIndex((a) => km <= a.bis)].events.push(e);
      }
      for (const a of abschnitte) a.events.sort((x, y) => x.beginn.localeCompare(y.beginn));
      return abschnitte.filter((a) => a.events.length);
    }
    const laufend: EventKurz[] = [];
    const nachTag = new Map<string, EventKurz[]>();
    for (const e of sichtbar) {
      if (laeuftGerade(e)) laufend.push(e);
      else {
        const t = wienTag(new Date(e.beginn));
        nachTag.set(t, [...(nachTag.get(t) ?? []), e]);
      }
    }
    const g = [...nachTag.entries()].map(([tag, liste]) => ({ titel: tagUeberschrift(tag), events: liste }));
    if (laufend.length) g.unshift({ titel: "Läuft gerade", events: laufend });
    return g;
  }, [events, sichtbar, sort]);

  const etwasGefiltert = FILTER_PARAMETER.some((p) => params.has(p));
  const zuruecksetzen = () => setze(Object.fromEntries(FILTER_PARAMETER.map((p) => [p, null])));

  // ── Texte für Kacheln, Fenster-Köpfe und die mitlaufende Zeile „Deine Auswahl“ ──
  const ortText = startpunkt.art === "daheim" ? `Daheim · ${startpunkt.name.replace(" an der Drau", "")}` : startpunkt.name;
  const zeitText = ZEITEN.find((z) => z.id === zeit)?.text ?? "";
  const regionName = (id: string) => REGIONEN[landVonRegion(id) ?? ""]?.liste.find((r) => r.id === id)?.name ?? id;
  const umkreisText = radius === "alle" ? "Alle Entfernungen" : radius === "5" ? "Nur im Ort" : `Bis ${radius} km`;
  // Gewählte Gebiete: Bundesländer + ganze Länder (ohne gewähltes Bundesland)
  const gebiete = [
    ...region.map(regionName),
    ...land.filter((l) => !region.some((r) => landVonRegion(r) === l)).map((l) => LAENDER[l]?.name ?? l),
  ];
  const weitText = gebiete.length
    ? radius === "alle"
      ? gebiete.length === 1
        ? `Ganz ${gebiete[0]}`
        : gebiete.join(", ")
      : `${umkreisText} · ${gebiete.join(", ")}`
    : umkreisText;
  const musikGewaehlt = MUSIK_IDS.filter((id) => kat.includes(id));
  const themenNamen = [
    ...(musikGewaehlt.length === MUSIK_IDS.length ? [MUSIK_GRUPPE.name] : musikGewaehlt.map((id) => KATEGORIEN.find((k) => k.id === id)?.name ?? id)),
    ...kat.filter((id) => !istMusik(id)).map((id) => KATEGORIEN.find((k) => k.id === id)?.name ?? id),
  ];
  const wasText = themenNamen.length === 0 ? "Alle Themen" : themenNamen.length === 1 ? themenNamen[0] : `${themenNamen.length} Themen`;
  // Lange Themennamen in der Zeile kürzen: „Advent & Weihnachtsmärkte“ → „Advent“, „DJ, Electronic & Party“ → „DJ“
  const kurz = (name: string) => (name.length > 14 ? name.split(/,| & /)[0] : name);
  const auswahl = [
    ortText,
    weitText,
    zeitText,
    themenNamen.length > 4 ? `${themenNamen.length} Themen` : themenNamen.map(kurz).join(", "),
    gratis ? "Nur gratis" : null,
    neu ? "Nur neue" : null,
  ].filter((x): x is string => !!x);
  const darstellungText = `${ANSICHTEN.find((a) => a.id === einstellungen.ansicht)?.text ?? "Kacheln"} · ${
    zusammenfassen ? "Termine zusammengefasst" : "jeder Termin einzeln"
  }`;
  const anzeigenText = !events
    ? "Wird gesucht …"
    : laedt
      ? "Wird gezählt …"
      : events.length >= MAX_LISTE
        ? `Über ${MAX_LISTE} Veranstaltungen anzeigen`
        : events.length === 0
          ? "Nichts gefunden – trotzdem schließen"
          : `${events.length} ${events.length === 1 ? "Veranstaltung" : "Veranstaltungen"} anzeigen`;

  // Mitlaufende Zeile erst zeigen, wenn die Kacheln aus dem Bild gescrollt sind
  const filterBereich = useRef<HTMLDivElement>(null);
  const [filterWeg, setFilterWeg] = useState(false);
  useEffect(() => {
    const el = filterBereich.current;
    if (!el) return;
    const beob = new IntersectionObserver(([e]) => setFilterWeg(!e.isIntersecting && e.boundingClientRect.top < 0), {
      rootMargin: "-100px 0px 0px 0px",
    });
    beob.observe(el);
    return () => beob.disconnect();
  }, []);
  // Höhe des mitlaufenden Kopfs messen → Tages-/Entfernungs-Überschriften kleben genau darunter
  const kopf = useRef<HTMLDivElement>(null);
  const [kopfHoehe, setKopfHoehe] = useState<number | null>(null);
  // Höhe der Zeile „Deine Auswahl“ (liegt über dem Inhalt) – Überschriften rücken darunter
  const [zeilenHoehe, setZeilenHoehe] = useState(0);
  const zeileBeob = useRef<ResizeObserver | null>(null);
  const zeileRef = (el: HTMLButtonElement | null) => {
    zeileBeob.current?.disconnect();
    if (!el) return setZeilenHoehe(0);
    zeileBeob.current = new ResizeObserver(() => setZeilenHoehe(el.offsetHeight));
    zeileBeob.current.observe(el);
  };
  useEffect(() => {
    const el = kopf.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setKopfHoehe(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)]">
      <h1 className="font-titel text-[2.1rem] leading-tight">Suchen</h1>

      {/* Suchfeld läuft beim Scrollen oben mit – darunter (nach dem Runterscrollen) die Zeile „Deine Auswahl“ */}
      <SuchFeld
        key={q}
        wert={q}
        // Gleicher Zeitraum wie die Vorschläge (12 Monate), damit die Trefferzahl in der Liste stimmt
        suchen={(t) => setze(t ? { q: t, zeit: "jahr" } : { q: null })}
        lat={startpunkt.lat}
        lng={startpunkt.lng}
        radius={radius === "alle" ? "alle" : Number(radius) || 50}
        // Dieselben Filter wie die Liste, damit „N Treffer" zur Liste passt
        filter={{ kat, land, region, gratis, neu }}
        kopfRef={kopf}
        zusatz={
          <AnimatePresence initial={false}>
            {filterWeg && (
              <motion.button
                key="auswahl"
                type="button"
                onClick={() => oeffnen(null)}
                ref={zeileRef}
                // Nur Ein-/Ausblenden, keine Höhenänderung – die Zeile liegt über dem Inhalt und verschiebt nichts
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="block w-full bg-background pb-2 text-left"
                aria-haspopup="dialog"
                aria-label={`Deine Auswahl: ${auswahl.join(", ")}. Antippen zum Ändern`}
              >
                <span className="flex items-center gap-2 rounded-2xl bg-see-zart p-2 text-see shadow-sm">
                  <span className="flex min-w-0 flex-1 flex-wrap gap-1">
                    {auswahl.map((t, i) => (
                      <span key={i} className="rounded-full bg-flaeche/70 px-2 py-0.5 text-[0.85rem] font-semibold leading-snug text-foreground">
                        {t}
                      </span>
                    ))}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-see px-2.5 py-1.5 text-[0.85rem] font-bold text-white">
                    <Pencil aria-hidden className="h-3.5 w-3.5" /> Ändern
                  </span>
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        }
      />

      {neu > 0 && (
        <button
          type="button"
          onClick={() => setze({ neu: null })}
          className="mt-4 flex min-h-12 items-center gap-2 rounded-full bg-abendsonne px-4 font-semibold text-white shadow"
        >
          <Sparkles className="h-5 w-5" /> Nur neue der letzten {neu === 1 ? "24 Stunden" : `${neu} Tage`}
          <X className="h-5 w-5" aria-label="Filter entfernen" />
        </button>
      )}

      <div ref={filterBereich} className="mt-4">
        {/* Vier Kacheln: Wo? · Wann? · Wie weit? · Was? – antippen öffnet „Deine Suche“ beim passenden Bereich */}
        <div className="grid grid-cols-2 gap-2">
          <Kachel onClick={() => oeffnen("wo")} icon={MapPin} farbe={FARBE.wo} frage="Wo?" wert={ortText} />
          <Kachel onClick={() => oeffnen("wann")} icon={CalendarDays} farbe={FARBE.wann} frage="Wann?" wert={zeitText} tour="wann" />
          <Kachel onClick={() => oeffnen("weit")} icon={MoveHorizontal} farbe={FARBE.weit} frage="Wie weit?" wert={weitText} tour="wie-weit" />
          <Kachel onClick={() => oeffnen("was")} icon={Shapes} farbe={FARBE.was} frage="Was?" wert={wasText} tour="mehr-filter" />
        </div>

        {/* Nur was keine Kachel zeigt – zum schnellen Wegnehmen */}
        {(gratis || etwasGefiltert) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {gratis && (
              <button
                type="button"
                onClick={() => setze({ gratis: null })}
                className="flex min-h-11 items-center gap-1.5 rounded-full bg-see-zart px-3.5 text-[0.95rem] font-semibold text-see"
              >
                <Tag aria-hidden className="h-4 w-4" /> Nur gratis <X className="h-4 w-4" aria-label="Filter entfernen" />
              </button>
            )}
            {etwasGefiltert && (
              <button type="button" onClick={zuruecksetzen} className="flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-see">
                <RotateCcw className="h-4 w-4" /> Zurücksetzen
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Fenster „Deine Suche“: alle Filter an einem Ort, die Seite dahinter bewegt sich nicht ── */}
      <UntenBlatt
        offen={fenster}
        titel="Deine Suche"
        schliessen={() => setFenster(false)}
        inhaltRef={inhalt}
        fuss={
          <button
            type="button"
            onClick={() => setFenster(false)}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-see px-4 text-lg font-bold text-white shadow"
          >
            {(laedt || !events) && <LoaderCircle aria-hidden className="h-5 w-5 animate-spin" />}
            {anzeigenText}
          </button>
        }
      >
        <Abschnitt id="wo" offen={abschnitt === "wo"} umklappen={() => umklappen("wo")} icon={MapPin} frage="Wo?" wert={ortText}>
          <StartpunktWahl
            titel="Von wo aus suchen? Ort, Postleitzahl oder Standort"
            andererOrtText="Ort oder PLZ wählen …"
            // Ort gewählt → zuerst nur zeigen, was dort selbst los ist; „Wie weit?“ macht es wieder größer
            nachOrtWahl={() => setze({ radius: "5", region: null, land: null })}
          />
        </Abschnitt>

        <Abschnitt id="wann" offen={abschnitt === "wann"} umklappen={() => umklappen("wann")} icon={CalendarDays} frage="Wann?" wert={zeitText}>
          <div className="flex flex-wrap gap-2">
            {ZEITEN.map((zt) => (
              <Chip key={zt.id} an={zeit === zt.id} onClick={() => setze({ zeit: zt.id })}>
                {zt.text}
              </Chip>
            ))}
          </div>
        </Abschnitt>

        <Abschnitt id="weit" offen={abschnitt === "weit"} umklappen={() => umklappen("weit")} icon={MoveHorizontal} frage="Wie weit?" wert={weitText}>
          <p className="mb-2 text-[0.9rem] font-semibold text-gedaempft">Umkreis um {ortText.replace("Daheim · ", "")}</p>
          <div className="flex flex-wrap gap-2">
            {UMKREISE.map((u) => (
              // Ein Umkreis sucht wieder ab dem Startpunkt – gewählte Länder/Bundesländer fallen dann weg
              <Chip key={u} an={radius === u && !region.length} onClick={() => setze({ radius: u, region: null, land: null })}>
                {u === "alle" ? "Alle" : u === "5" ? "Nur im Ort" : `${u} km`}
              </Chip>
            ))}
          </div>

          <p className="mb-2 mt-5 flex items-center gap-1.5 text-[0.9rem] font-semibold text-gedaempft">
            <Globe aria-hidden className="h-4 w-4" /> Oder ein ganzes Land bzw. Bundesland
          </p>
          <ul className="flex flex-col gap-2">
            {Object.entries(LAENDER).map(([id, l]) => {
              const regionen = REGIONEN[id];
              const eigene = region.filter((r) => landVonRegion(r) === id);
              const ganz = land.includes(id) && eigene.length === 0;
              const aktiv = ganz || eigene.length > 0;
              // Land ohne Bundesländer (Slowenien): ein einfacher Schalter
              if (!regionen)
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-pressed={ganz}
                      onClick={() => ganzesLandUmschalten(id)}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left ring-1 transition-colors ${
                        ganz ? "bg-see text-white ring-see" : "bg-flaeche-2 ring-linie"
                      }`}
                    >
                      <span aria-hidden className="text-xl">{l.flagge}</span>
                      <span className="min-w-0 flex-1 font-semibold">Ganz {l.name}</span>
                      <Zahl n={z ? (z[id] ?? 0) : undefined} an={ganz} />
                      {ganz && <Check aria-hidden className="h-5 w-5" />}
                    </button>
                  </li>
                );
              const auf = landAuf === id;
              return (
                <li key={id} className={`overflow-hidden rounded-2xl ring-1 ${aktiv ? "ring-see" : "ring-linie"} bg-flaeche-2`}>
                  <button
                    type="button"
                    aria-expanded={auf}
                    onClick={() => setLandAuf(auf ? null : id)}
                    className="flex min-h-14 w-full items-center gap-3 px-3 text-left"
                  >
                    <span aria-hidden className="text-xl">{l.flagge}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{l.name}</span>
                      <span className={`block text-[0.85rem] ${aktiv ? "font-semibold text-see" : "text-gedaempft"}`}>
                        {ganz ? `Ganz ${l.name}` : eigene.length ? eigene.map(regionName).join(", ") : `${regionen.titel} wählen`}
                      </span>
                    </span>
                    <Zahl n={z ? (z[id] ?? 0) : undefined} an={false} />
                    <ChevronDown aria-hidden className={`h-5 w-5 shrink-0 text-gedaempft transition-transform ${auf ? "rotate-180" : ""}`} />
                  </button>
                  {auf && (
                    <div className="grid grid-cols-2 gap-1.5 px-2.5 pb-2.5">
                      <button
                        type="button"
                        aria-pressed={ganz}
                        onClick={() => ganzesLandUmschalten(id)}
                        className={`col-span-2 flex min-h-12 items-center gap-2 rounded-xl px-3 text-left font-semibold ring-1 transition-colors ${
                          ganz ? "bg-see text-white ring-see" : "bg-flaeche ring-linie"
                        }`}
                      >
                        {ganz && <Check aria-hidden className="h-4 w-4" />}
                        <span className="flex-1">Ganz {l.name}</span>
                        <Zahl n={z ? (z[id] ?? 0) : undefined} an={ganz} />
                      </button>
                      {regionen.liste.map((r) => {
                        const an = region.includes(r.id);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            aria-pressed={an}
                            onClick={() => regionUmschalten(r.id)}
                            className={`flex min-h-12 items-center gap-1.5 rounded-xl px-2.5 text-left ring-1 transition-colors ${
                              an ? "bg-see text-white ring-see" : "bg-flaeche ring-linie"
                            }`}
                          >
                            <span className="min-w-0 flex-1">
                              <span lang="de" className="block hyphens-auto text-[0.92rem] font-semibold leading-tight">
                                {r.name}
                              </span>
                              {z && (
                                <span className={`block text-[0.78rem] font-semibold ${an ? "text-white/85" : "text-gedaempft"}`}>
                                  {(z[r.id] ?? 0).toLocaleString("de-AT")}
                                </span>
                              )}
                            </span>
                            {an && <Check aria-hidden className="h-4 w-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {gebiete.length > 0 && (
            <p className="mt-3 text-[0.9rem] text-gedaempft">Bei einem Land oder Bundesland wird das ganze Gebiet gezeigt. Ein Umkreis oben hebt das wieder auf.</p>
          )}
        </Abschnitt>

        <Abschnitt id="was" offen={abschnitt === "was"} umklappen={() => umklappen("was")} icon={Shapes} frage="Was?" wert={wasText}>
          <p className="mb-2 px-1 text-[0.9rem] text-gedaempft">Nichts angetippt = alle Themen. Die Zahl zeigt, wie viele es gerade gibt.</p>
          <ThemenWahl gewaehlt={kat} aendern={(neuKat) => setze({ kat: neuKat.join(",") || null })} zahlen={themenZahlen} />
        </Abschnitt>

        <div className="py-3">
          <Schalter
            an={gratis}
            onClick={() => setze({ gratis: gratis ? null : "1" })}
            icon={Tag}
            farbe="var(--see)"
            text="Nur gratis"
            unten={gratis ? "Nur Veranstaltungen ohne Eintritt" : "Auch mit Eintritt"}
          />
        </div>

        <Abschnitt
          id="darstellung"
          offen={abschnitt === "darstellung"}
          umklappen={() => umklappen("darstellung")}
          icon={LayoutGrid}
          frage="Darstellung"
          wert={darstellungText}
        >
          <div className="flex flex-col gap-2">
            <AnsichtWahl className="w-full" />
            <Schalter
              an={zusammenfassen}
              onClick={() => setzeEinstellungen({ termineZusammenfassen: !zusammenfassen })}
              icon={CalendarDays}
              farbe="var(--abendsonne)"
              text="Mehrere Termine zusammenfassen"
              unten={zusammenfassen ? "Gleiche Veranstaltung nur einmal, mit „weitere Termine“" : "Jeder Termin einzeln"}
            />
          </div>
        </Abschnitt>

        {etwasGefiltert && (
          <button
            type="button"
            onClick={zuruecksetzen}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl font-semibold text-see ring-1 ring-linie"
          >
            <RotateCcw aria-hidden className="h-4 w-4" /> Alles zurücksetzen
          </button>
        )}
      </UntenBlatt>

      <div className="mt-5" aria-live="polite">
        {(!bereit || (laedt && !events)) && (
          <div className="flex items-center justify-center gap-3 py-12 text-gedaempft">
            <LoaderCircle className="h-7 w-7 animate-spin" /> Wird gesucht …
          </div>
        )}
        {fehler && <p className="rounded-3xl bg-abendsonne-zart p-5 text-abendsonne">{fehler}</p>}
        {events && !fehler && (
          <div className="mb-2 flex flex-col gap-2">
            <p className="text-[0.95rem] text-gedaempft">
              {laedt
                ? "Wird aktualisiert …"
                : events.length >= MAX_LISTE
                  ? `Mehr als ${MAX_LISTE} Veranstaltungen – hier die nächsten ${MAX_LISTE}. Mit Zeitraum, Umkreis oder Themen grenzt du ein.`
                  : `${events.length} ${events.length === 1 ? "Veranstaltung" : "Veranstaltungen"} gefunden`}
            </p>
            <div role="group" aria-label="Sortieren" className="flex w-full rounded-full bg-flaeche-2 p-1 ring-1 ring-linie">
              {(
                [
                  // „Nächste zuerst“ war missverständlich (zeitlich?) → „Nach Entfernung“ passt zu „Nach Datum“
                  { id: "naehe", text: "Nach Entfernung", Icon: MapPin },
                  { id: "datum", text: "Nach Datum", Icon: CalendarDays },
                ] as const
              ).map(({ id, text, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={sort === id}
                  onClick={() => setze({ sort: id === "naehe" ? null : "datum" })}
                  className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[0.9rem] font-semibold transition-colors ${
                    sort === id ? "bg-see text-white shadow" : "text-gedaempft hover:text-foreground"
                  }`}
                >
                  <Icon aria-hidden className="h-5 w-5" /> {text}
                </button>
              ))}
            </div>
          </div>
        )}
        {events?.length === 0 && !laedt && (
          <div className="rounded-3xl bg-flaeche-2 p-6 text-center">
            <p className="font-titel text-xl">Nichts gefunden</p>
            <p className="mt-2 text-gedaempft">Probier einen größeren Umkreis oder einen längeren Zeitraum.</p>
            <button type="button" onClick={() => oeffnen("weit")} className="mt-4 min-h-12 rounded-full bg-see px-5 font-semibold text-white">
              Suche ändern
            </button>
          </div>
        )}
        {gruppen.map((g) => (
          <section key={g.titel} className="mt-6">
            <h2
              className="sticky top-[calc(env(safe-area-inset-top)+5.25rem)] z-10 -mx-5 bg-background/95 px-5 py-2 font-titel text-xl backdrop-blur"
              // Genau unter dem mitlaufenden Kopf (Suchfeld + ggf. Zeile „Deine Auswahl“)
              style={kopfHoehe ? { top: kopfHoehe + (filterWeg ? zeilenHoehe : 0) } : undefined}
            >
              {g.titel}
            </h2>
            <div className="mt-2">
              <EventListe events={g.events} zeigeTag={sort === "naehe" || g.titel === "Läuft gerade"} weitereTermine={weitere} />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
