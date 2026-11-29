"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, ChevronDown, Globe, LoaderCircle, MapPin, MoveHorizontal, Pencil, RotateCcw, Shapes, Sparkles, X } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { useEvents } from "@/lib/client/use-events";
import { useStunde } from "@/lib/client/use-stunde";
import { aufStunde, useZahlen } from "@/lib/client/use-zahlen";
import { AnsichtWahl, EventListe } from "@/components/EventListe";
import { StartpunktWahl } from "@/components/StartpunktWahl";
import { SuchFeld } from "@/components/SuchFeld";
import { ThemenWahl } from "@/components/ThemenWahl";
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
/** Bei „Nächste zuerst“: Liste in Entfernungs-Abschnitte teilen statt nach Tagen */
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

/** Kleine Zahl im Chip (wie viele Veranstaltungen) – 0 bleibt sichtbar, aber blass */
function Zahl({ n, an }: { n: number | undefined; an: boolean }) {
  if (n == null) return null;
  return <span className={`text-[0.85rem] font-bold ${an ? "text-white/85" : n === 0 ? "text-gedaempft/60" : "text-gedaempft"}`}>{n}</span>;
}

/** Knopf, der einen Filter-Bereich auf- und zuklappt */
function Klapper({ offen, onClick, icon: Icon, text, anzahl }: { offen: boolean; onClick: () => void; icon: typeof MapPin; text: string; anzahl: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={offen}
      className={`flex min-h-12 items-center gap-2 rounded-full px-4 font-semibold ring-1 transition-colors ${
        offen ? "bg-see-zart text-see ring-see" : "bg-flaeche ring-linie hover:bg-see-zart"
      }`}
    >
      <Icon className="h-5 w-5" /> {text}
      {anzahl > 0 && <span className="rounded-full bg-see px-2 text-[0.85rem] text-white">{anzahl}</span>}
      <ChevronDown className={`h-4 w-4 transition-transform ${offen ? "rotate-180" : ""}`} />
    </button>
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
      {children}
    </button>
  );
}

/** Eine der vier großen Kacheln „Wo? · Wann? · Wie weit? · Was?“ – zeigt die aktuelle Wahl, Antippen klappt auf */
function Kachel({
  offen,
  onClick,
  icon: Icon,
  farbe,
  frage,
  wert,
  tour,
}: {
  offen: boolean;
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
      aria-expanded={offen}
      className={`relative flex min-h-[5.25rem] flex-col justify-between gap-1 overflow-hidden rounded-3xl p-3 text-left transition-all ${
        offen ? "shadow-karte ring-2" : "shadow-sm ring-1 ring-linie active:scale-[0.98]"
      }`}
      style={
        offen
          ? { background: `color-mix(in oklab, ${farbe} 14%, var(--flaeche))`, ["--tw-ring-color" as string]: farbe }
          : { background: `linear-gradient(150deg, color-mix(in oklab, ${farbe} 10%, var(--flaeche)) 0%, var(--flaeche) 70%)` }
      }
    >
      <span className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style={{ background: farbe }}>
          <Icon aria-hidden className="h-[1.1rem] w-[1.1rem]" />
        </span>
        <span className="min-w-0 flex-1 whitespace-nowrap text-[0.95rem] font-bold" style={{ color: farbe }}>
          {frage}
        </span>
      </span>
      <span className="flex items-end gap-1">
        <span className="line-clamp-2 min-w-0 flex-1 text-[1.05rem] font-semibold leading-snug [overflow-wrap:anywhere]">{wert}</span>
        <ChevronDown aria-hidden className={`mb-0.5 h-5 w-5 shrink-0 text-gedaempft transition-transform ${offen ? "rotate-180" : ""}`} />
      </span>
    </button>
  );
}

export function SuchSeite() {
  const { bereit, startpunkt, einstellungen, setzeEinstellungen } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const pfad = usePathname();
  const [offen, setOffen] = useState<"wo" | "wann" | "weit" | "was" | "land" | null>(null);
  const auf = (bereich: NonNullable<typeof offen>) => setOffen((o) => (o === bereich ? null : bereich));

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
  const umschalten = (feld: "kat" | "land" | "region", wert: string) => {
    const liste = (new URLSearchParams(window.location.search).get(feld) ?? "").split(",").filter(Boolean);
    return (liste.includes(wert) ? liste.filter((x) => x !== wert) : [...liste, wert]).join(",");
  };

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

  // Zahlen pro Land (im Umkreis – so viele zeigt die Liste nach dem Antippen) und Bundesland (ganzes Bundesland),
  // nur wenn „Land & Bundesland" offen ist. Auf die Stunde gerundet, sonst springen die Knöpfe bei jedem Antippen.
  const z = useZahlen(
    offen === "land" && abfrage
      ? {
          von: aufStunde(abfrage.von),
          bis: aufStunde(abfrage.bis),
          kat: kat.join(","),
          gratis: gratis ? "1" : "",
          q,
          neu: neu ? String(neu) : "",
          ...(abfrage.radius === "alle" ? {} : { lat: String(abfrage.lat), lng: String(abfrage.lng), radius: String(abfrage.radius) }),
        }
      : null
  );

  // Treffer pro Thema (mit allen übrigen Filtern) – nur wenn „Was?“ offen ist
  const themenZahlen = useZahlen(
    offen === "was" && abfrage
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

  const landUmschalten = (id: string) => {
    const neuLand = umschalten("land", id);
    // Land abgewählt → seine Bundesländer auch weg
    const neuRegion = neuLand.split(",").includes(id) ? regionText : region.filter((r) => landVonRegion(r) !== id).join(",");
    setze({ land: neuLand || null, region: neuRegion || null });
  };
  // Ein Bundesland ersetzt den Umkreis (wie bei Willhaben): es wird das ganze Bundesland gezeigt
  const regionUmschalten = (id: string) => setze({ region: umschalten("region", id) || null, radius: "alle" });
  const ganzesLand = (l: string) => setze({ region: region.filter((r) => landVonRegion(r) !== l).join(",") || null });

  // Gleiche Veranstaltung an mehreren Tagen → eine Karte mit „+N weitere Termine“ (abschaltbar)
  const zusammenfassen = einstellungen.termineZusammenfassen !== false;
  const { liste: sichtbar, weitere } = useMemo(() => {
    if (!events) return { liste: [] as EventKurz[], weitere: new Map<string, EventKurz[]>() };
    if (!zusammenfassen) return { liste: events, weitere: new Map<string, EventKurz[]>() };
    // Reihenfolge der Serverliste beibehalten (bei „Nächste zuerst“ = Entfernung), sichtbar bleibt der nächste Termin
    return termineZusammenfassenInReihenfolge(events);
  }, [events, zusammenfassen]);

  // Nach Tagen gruppieren; laufende mehrtägige Events kommen oben in „Läuft gerade“.
  // Bei „Nächste zuerst“ stattdessen nach Entfernung – innerhalb eines Abschnitts aber nach Datum (Michis Wunsch).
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

  const filterAnzahl = kat.length + land.length + region.length + (gratis ? 1 : 0);

  // ── Texte für die Kacheln und die mitlaufende Zeile „Deine Auswahl“ ──
  const ortText = startpunkt.art === "daheim" ? `Daheim · ${startpunkt.name.replace(" an der Drau", "")}` : startpunkt.name;
  const zeitText = ZEITEN.find((z) => z.id === zeit)?.text ?? "";
  const regionName = (id: string) => REGIONEN[landVonRegion(id) ?? ""]?.liste.find((r) => r.id === id)?.name ?? id;
  const weitText = region.length
    ? region.length === 1
      ? `Ganz ${regionName(region[0])}`
      : `${region.length} Bundesländer`
    : radius === "alle"
      ? "Alle Entfernungen"
      : radius === "5"
        ? "Nur im Ort"
        : `Bis ${radius} km`;
  const musikGewaehlt = MUSIK_IDS.filter((id) => kat.includes(id));
  const themenNamen = [
    ...(musikGewaehlt.length === MUSIK_IDS.length ? [MUSIK_GRUPPE.name] : musikGewaehlt.map((id) => KATEGORIEN.find((k) => k.id === id)?.name ?? id)),
    ...kat.filter((id) => !istMusik(id)).map((id) => KATEGORIEN.find((k) => k.id === id)?.name ?? id),
  ];
  const wasText = themenNamen.length === 0 ? "Alle Themen" : themenNamen.length === 1 ? themenNamen[0] : `${themenNamen.length} Themen`;
  const landNamen = region.length ? region.map(regionName) : land.map((l) => LAENDER[l]?.name ?? l);
  // Lange Themennamen in der Zeile kürzen: „Advent & Weihnachtsmärkte“ → „Advent“, „DJ, Electronic & Party“ → „DJ“
  const kurz = (name: string) => (name.length > 14 ? name.split(/,| & /)[0] : name);
  const auswahl = [
    ortText,
    region.length ? null : weitText,
    landNamen.join(", "),
    zeitText,
    themenNamen.length > 4 ? `${themenNamen.length} Themen` : themenNamen.map(kurz).join(", "),
    gratis ? "Nur gratis" : null,
    neu ? "Nur neue" : null,
  ].filter((x): x is string => !!x);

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
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                ref={zeileRef}
                // Nur Ein-/Ausblenden, keine Höhenänderung – die Zeile liegt über dem Inhalt und verschiebt nichts
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="block w-full bg-background pb-2 text-left"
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
        {/* Vier Kacheln: Wo? · Wann? · Wie weit? · Was? – antippen klappt die Auswahl darunter auf */}
        <div className="grid grid-cols-2 gap-2.5">
          <Kachel offen={offen === "wo"} onClick={() => auf("wo")} icon={MapPin} farbe="var(--see)" frage="Wo?" wert={ortText} />
          <Kachel offen={offen === "wann"} onClick={() => auf("wann")} icon={CalendarDays} farbe="var(--abendsonne)" frage="Wann?" wert={zeitText} tour="wann" />
          <Kachel offen={offen === "weit"} onClick={() => auf("weit")} icon={MoveHorizontal} farbe="var(--laerche)" frage="Wie weit?" wert={weitText} tour="wie-weit" />
          <Kachel offen={offen === "was"} onClick={() => auf("was")} icon={Shapes} farbe="#7C3AED" frage="Was?" wert={wasText} tour="mehr-filter" />
        </div>

        <AnimatePresence initial={false} mode="wait">
          {offen && offen !== "land" && (
            <motion.div
              key={offen}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className={offen === "was" ? "mt-3" : "mt-3 rounded-3xl bg-flaeche-2 p-4"}
            >
              {offen === "wo" && (
                <StartpunktWahl
                  titel="Von wo aus suchen? Ort, Postleitzahl oder Standort"
                  andererOrtText="Ort oder PLZ wählen …"
                  // Ort gewählt → zuerst nur zeigen, was dort selbst los ist; „Wie weit?“ macht es wieder größer
                  nachOrtWahl={() => {
                    setze({ radius: "5", region: null });
                    setOffen(null);
                  }}
                />
              )}
              {offen === "wann" && (
                <>
                  <p className="mb-2 text-[0.9rem] font-semibold text-gedaempft">Welcher Zeitraum?</p>
                  <div className="flex flex-wrap gap-2">
                    {ZEITEN.map((z) => (
                      <Chip
                        key={z.id}
                        an={zeit === z.id}
                        onClick={() => {
                          setze({ zeit: z.id });
                          setOffen(null);
                        }}
                      >
                        {z.text}
                      </Chip>
                    ))}
                  </div>
                </>
              )}
              {offen === "weit" && (
                <>
                  <p className="mb-2 text-[0.9rem] font-semibold text-gedaempft">Wie weit von {ortText.replace("Daheim · ", "")} aus?</p>
                  <div className="flex flex-wrap gap-2">
                    {UMKREISE.map((u) => (
                      // Ein km-Umkreis sucht wieder ab dem Startpunkt – gewählte Bundesländer fallen dann weg
                      <Chip
                        key={u}
                        an={radius === u && !region.length}
                        onClick={() => {
                          setze(u === "alle" ? { radius: u } : { radius: u, region: null });
                          setOffen(null);
                        }}
                      >
                        {u === "alle" ? "Alle" : u === "5" ? "Nur im Ort" : `${u} km`}
                      </Chip>
                    ))}
                  </div>
                  {region.length > 0 && (
                    <p className="mt-3 text-[0.9rem] text-gedaempft">
                      Gerade ist ein Bundesland gewählt – es wird das ganze Bundesland gezeigt. Ein Umkreis hebt das wieder auf.
                    </p>
                  )}
                </>
              )}
              {offen === "was" && (
                <>
                  <p className="mb-2 px-1 text-[0.9rem] text-gedaempft">Nichts angetippt = alle Themen. Die Zahl zeigt, wie viele es gerade gibt.</p>
                  <ThemenWahl gewaehlt={kat} aendern={(neuKat) => setze({ kat: neuKat.join(",") || null })} zahlen={themenZahlen} />
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Weitere Filter in einer Zeile */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Klapper offen={offen === "land"} onClick={() => auf("land")} icon={Globe} text="Bundesland" anzahl={land.length + region.length} />
          <Chip an={gratis} onClick={() => setze({ gratis: gratis ? null : "1" })}>
            Nur gratis
          </Chip>
          {filterAnzahl > 0 && (
            <button
              type="button"
              onClick={() => setze({ kat: null, land: null, region: null, gratis: null })}
              className="flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold text-see"
            >
              <RotateCcw className="h-4 w-4" /> Zurücksetzen
            </button>
          )}
        </div>
      </div>

      {offen === "land" && (
        <div className="mt-3 rounded-3xl bg-flaeche-2 p-4">
          <p className="font-semibold">In welchem Land?</p>
          <p className="text-[0.9rem] text-gedaempft">Nichts angetippt = alle Länder. Bei Österreich und Italien kannst du danach einzelne Bundesländer bzw. Regionen wählen.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(LAENDER).map(([id, l]) => (
              <Chip key={id} an={land.includes(id)} onClick={() => landUmschalten(id)}>
                <span aria-hidden>{l.flagge}</span> {l.name} <Zahl n={z ? (z[id] ?? 0) : undefined} an={land.includes(id)} />
              </Chip>
            ))}
          </div>

          {land
            .filter((l) => REGIONEN[l])
            .map((l) => {
              const gewaehlt = region.filter((r) => landVonRegion(r) === l);
              return (
                <div key={l} className="mt-4 rounded-2xl bg-flaeche p-3 ring-1 ring-linie">
                  <p className="font-semibold">
                    <span aria-hidden>{LAENDER[l].flagge}</span> {REGIONEN[l].titel} in {LAENDER[l].name}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Chip an={gewaehlt.length === 0} onClick={() => ganzesLand(l)}>
                      Ganz {LAENDER[l].name}
                    </Chip>
                    {REGIONEN[l].liste.map((r) => (
                      <Chip key={r.id} an={region.includes(r.id)} onClick={() => regionUmschalten(r.id)}>
                        {r.name} <Zahl n={z ? (z[r.id] ?? 0) : undefined} an={region.includes(r.id)} />
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            })}
          {region.length > 0 && (
            <p className="mt-3 text-[0.9rem] text-gedaempft">
              Bei einem Bundesland wird das ganze Bundesland gezeigt – „Wie weit?“ steht deshalb auf „Alle“.
            </p>
          )}
        </div>
      )}

      <div className="mt-6" aria-live="polite">
        {(!bereit || (laedt && !events)) && (
          <div className="flex items-center justify-center gap-3 py-12 text-gedaempft">
            <LoaderCircle className="h-7 w-7 animate-spin" /> Wird gesucht …
          </div>
        )}
        {fehler && <p className="rounded-3xl bg-abendsonne-zart p-5 text-abendsonne">{fehler}</p>}
        {events && !fehler && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[0.95rem] text-gedaempft">
              {laedt
                ? "Wird aktualisiert …"
                : events.length >= MAX_LISTE
                  ? `Mehr als ${MAX_LISTE} Veranstaltungen – hier die nächsten ${MAX_LISTE}. Mit Zeitraum, Umkreis oder Themen grenzt du ein.`
                  : `${events.length} ${events.length === 1 ? "Veranstaltung" : "Veranstaltungen"} gefunden`}
            </p>
            {/* Gleiche Leiste wie „Groß · Kacheln · Liste“ – braucht nur eine Zeile */}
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
            <AnsichtWahl className="w-full" />
            {/* Schalter: wiederkehrende Termine (z. B. jeden Freitag Markt) als eine Karte zeigen */}
            <button
              type="button"
              role="switch"
              aria-checked={zusammenfassen}
              onClick={() => setzeEinstellungen({ termineZusammenfassen: !zusammenfassen })}
              className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-flaeche-2 px-4 text-left ring-1 ring-linie"
            >
              <CalendarDays className="h-5 w-5 shrink-0 text-abendsonne" />
              <span className="min-w-0 flex-1 text-[0.95rem] font-semibold">
                Mehrere Termine zusammenfassen
                <span className="block text-[0.85rem] font-normal text-gedaempft">
                  {zusammenfassen ? `${weitere.size ? `${weitere.size}× mit „weitere Termine“` : "Gleiche Veranstaltung nur einmal"}` : "Jeder Termin einzeln"}
                </span>
              </span>
              <span
                aria-hidden
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${zusammenfassen ? "bg-see" : "bg-linie"}`}
              >
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${zusammenfassen ? "left-6" : "left-1"}`} />
              </span>
            </button>
          </div>
        )}
        {events?.length === 0 && !laedt && (
          <div className="rounded-3xl bg-flaeche-2 p-6 text-center">
            <p className="font-titel text-xl">Nichts gefunden</p>
            <p className="mt-2 text-gedaempft">Probier einen größeren Umkreis oder einen längeren Zeitraum.</p>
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
