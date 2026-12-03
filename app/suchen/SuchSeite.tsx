"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, LoaderCircle, MapPin, Pencil, RotateCcw, Sparkles, Tag, X } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { useEvents } from "@/lib/client/use-events";
import { useStunde } from "@/lib/client/use-stunde";
import { suchZeitraum, useSuche } from "@/lib/client/suche";
import { EventListe } from "@/components/EventListe";
import { SuchFeld } from "@/components/SuchFeld";
import { ModusWahl, SuchFenster, SuchKarte, datumText, useSuchFensterZustand, useSuchTexte } from "@/components/SuchFenster";
import { type EventKurz } from "@/lib/event-typ";
import { laeuftGerade, nachErstemTag, tagUeberschrift, wienTag } from "@/lib/datum";
import { termineZusammenfassenInReihenfolge } from "@/lib/client/termine-gruppieren";

/** Bei „Nach Entfernung“: Liste in Entfernungs-Abschnitte teilen statt nach Tagen */
const ABSTAENDE = [
  { bis: 5, titel: "Bis 5 km" },
  { bis: 10, titel: "5 bis 10 km" },
  { bis: 25, titel: "10 bis 25 km" },
  { bis: 50, titel: "25 bis 50 km" },
  { bis: 100, titel: "50 bis 100 km" },
  { bis: Infinity, titel: "Über 100 km" },
];
/** Ein Abschnitt der Liste (ein Tag, eine Entfernung oder „Läuft gerade“) */
type Gruppe = { titel: string; events: EventKurz[]; laufend?: boolean };
/** Höchstens so viele Veranstaltungen in der Liste (darüber: Hinweis zum Eingrenzen) */
const MAX_LISTE = 500;

export function SuchSeite() {
  const { bereit, startpunkt, einstellungen, setzeStartpunkt } = useApp();
  // Gemeinsame Suche mit der Karte (Filter stehen in der Adresse)
  const s = useSuche();
  const { zeit, datum, bisDatum, radius, kat, land, region, gratis, q, neu, setze, etwasGefiltert, zuruecksetzen, wirksam } = s;
  // Fenster „Deine Suche“
  const f = useSuchFensterZustand(s);
  const { auswahl } = useSuchTexte(s);
  // Standard: nächste zuerst (Michi: „die am nächsten bei mir zuerst“), umschaltbar auf Datum
  // Ein einzelner gewählter Tag: „Nach Datum“ sagt nichts – dann immer nach Entfernung (Michis Wunsch)
  const einTag = zeit === "datum" && !(bisDatum && bisDatum > datum);
  const sortWahl = useSearchParams().get("sort") === "datum" ? "datum" : "naehe";
  const sort: "naehe" | "datum" = einTag ? "naehe" : sortWahl;
  const stunde = useStunde(); // rechnet den Zeitraum neu, wenn die App über Nacht offen blieb
  const zeitraum = useMemo(() => (stunde ? suchZeitraum(zeit, datum, bisDatum) : null), [stunde, zeit, datum, bisDatum]);
  // Erster Tag der Suche: Was schon vorher begonnen hat, zeigt die Liste mit diesem Tag (nicht mit „Do 1. Jän“)
  const ab = zeitraum ? wienTag(zeitraum.von) : undefined;
  const abfrage = useMemo(() => {
    if (!bereit || !zeitraum) return null;
    const { von, bis } = zeitraum;
    // Bei Suchtext „Überall“ gelten Ort/Umkreis/Themen nicht (siehe useSuche → wirksam)
    return {
      lat: startpunkt.lat,
      lng: startpunkt.lng,
      radius: wirksam.radius === "alle" ? ("alle" as const) : Number(wirksam.radius) || 50,
      von,
      bis,
      kat: wirksam.kat,
      land: wirksam.land,
      region: wirksam.region,
      gratis: wirksam.gratis,
      q,
      neu: wirksam.neu,
      max: MAX_LISTE,
      sort,
    };
  }, [bereit, zeitraum, startpunkt.lat, startpunkt.lng, wirksam, q, sort]);
  const { events, fehler, laedt } = useEvents(abfrage);
  // Datum mehr als 60 Tage voraus?
  // (gemessen an der Stunde aus useStunde – „jetzt“ darf beim Zeichnen nicht direkt abgefragt werden)
  const weitWeg = zeit === "datum" && !!datum && !!stunde && new Date(`${datum}T12:00:00`).getTime() - new Date(`${stunde}:00:00Z`).getTime() > 60 * 86_400_000;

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
  // „Nach Datum“ heißt dabei immer: der erste Tag, an dem es im gesuchten Zeitraum stattfindet. Eine Führung „seit 1. Jänner“
  // steht bei einer Suche 7.–9. Mai also beim 7. Mai – nach dem, was dort neu beginnt (Michi: „wieder Einträge von Jänner“).
  const gruppen = useMemo((): Gruppe[] => {
    if (!events || !ab) return [];
    const reihenfolge = nachErstemTag(ab);
    if (sort === "naehe") {
      const abschnitte = ABSTAENDE.map((a) => ({ titel: a.titel, events: [] as EventKurz[] }));
      for (const e of sichtbar) {
        const km = e.entfernungKm ?? Infinity;
        abschnitte[ABSTAENDE.findIndex((a) => km <= a.bis)].events.push(e);
      }
      for (const a of abschnitte) a.events.sort(reihenfolge);
      return abschnitte.filter((a) => a.events.length);
    }
    // Eigenes Datum (ein Tag oder von–bis): Tag für Tag ab dem ersten Tag. Schon vorher Begonnenes (Ausstellung,
    // mehrtägiger Kirchtag) steht beim ersten Tag – kurze Feste vor ganzjährigen Angeboten.
    // Ohne eigenes Datum: Laufendes oben unter „Läuft gerade“.
    const mitDatum = zeit === "datum";
    const laufend: EventKurz[] = [];
    const nachTag = new Map<string, EventKurz[]>();
    for (const e of [...sichtbar].sort(reihenfolge)) {
      const t = wienTag(new Date(e.beginn));
      if (!mitDatum && laeuftGerade(e)) laufend.push(e);
      else {
        const tag = t < ab ? ab : t;
        nachTag.set(tag, [...(nachTag.get(tag) ?? []), e]);
      }
    }
    const g: Gruppe[] = [...nachTag.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tag, liste]) => ({ titel: tagUeberschrift(tag), events: liste }));
    if (laufend.length) g.unshift({ titel: "Läuft gerade", events: laufend, laufend: true });
    return g;
  }, [events, ab, sichtbar, sort, zeit]);

  const anzeigenText = !events
    ? "Wird gesucht …"
    : laedt
      ? "Wird gezählt …"
      : events.length >= MAX_LISTE
        ? `Über ${MAX_LISTE} Veranstaltungen anzeigen`
        : events.length === 0
          ? "Nichts gefunden – trotzdem schließen"
          : `${events.length} ${events.length === 1 ? "Veranstaltung" : "Veranstaltungen"} anzeigen`;

  // Mitlaufende Zeile erst zeigen, wenn die Karte „Deine Suche“ aus dem Bild gescrollt ist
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
        // Gleicher Zeitraum wie die Vorschläge (12 Monate), damit die Trefferzahl in der Liste stimmt –
        // ein selbst gewähltes Datum bleibt aber (sonst wäre „7.–9. Mai“ nach dem Tippen von „Konzert“ weg)
        suchen={(t) => setze(t ? { q: t, ...(zeit === "datum" ? {} : { zeit: "jahr" }) } : { q: null })}
        datumBereich={
          zeit === "datum" && zeitraum
            ? { von: zeitraum.von.toISOString(), bis: zeitraum.bis.toISOString(), text: datumText(datum, bisDatum) }
            : null
        }
        lat={startpunkt.lat}
        lng={startpunkt.lng}
        radius={radius === "alle" ? "alle" : Number(radius) || 50}
        // Dieselben Filter wie die Liste, damit „N Treffer" zur Liste passt (bei „Überall“ ohne)
        filter={{ kat, land, region, gratis, neu }}
        nurAuswahl={s.nurAuswahl}
        setzeModus={s.setzeModus}
        uebernehmen={(angaben, ort) => {
          // Vorschlag der KI als Suche übernehmen (Themen, Zeitraum, Umkreis) – bei genanntem Ort dort suchen
          if (ort) setzeStartpunkt({ art: "anders", name: ort.name, lat: ort.lat, lng: ort.lng });
          setze(angaben);
        }}
        kopfRef={kopf}
        zusatz={
          <AnimatePresence initial={false}>
            {filterWeg && (
              <motion.button
                key="auswahl"
                type="button"
                onClick={() => f.oeffnen(null)}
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

      {/* Suchtext aktiv: überall oder nur in der eingestellten Suche? */}
      {q && (
        <div className="mt-3 rounded-2xl bg-flaeche-2 p-2 ring-1 ring-linie">
          <p className="px-2 pb-1.5 pt-0.5 text-[0.9rem] text-gedaempft">
            Suche nach <strong className="text-foreground">„{q}“</strong>
            {s.ueberall ? " – in allen Orten und Themen" : " – nur in deiner Auswahl unten"}
          </p>
          <ModusWahl nurAuswahl={s.nurAuswahl} setzeModus={s.setzeModus} />
        </div>
      )}

      <div ref={filterBereich} className="mt-4">
        {/* Eine Karte zeigt die ganze Suche – antippen öffnet „Deine Suche“ (Michi: vier Kacheln, die alle dasselbe öffnen, wirken komisch) */}
        <SuchKarte suche={s} oeffnen={() => f.oeffnen(null)} dataTour="such-karte" />

        {/* Nur was die Karte nicht zeigt – zum schnellen Wegnehmen */}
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
      <SuchFenster suche={s} zustand={f} fussText={anzeigenText} laedt={laedt || !events} mitDarstellung />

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
            {!einTag && (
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
            )}
          </div>
        )}
        {/* Gewähltes Datum weit in der Zukunft: dort ist meist noch wenig eingetragen (nicht bei Suchwort/Thema – da ist wenig normal) */}
        {events && !laedt && zeit === "datum" && weitWeg && events.length < 15 && !q && !kat.length && (
          <p className="mb-3 rounded-2xl bg-abendsonne-zart p-4 text-[0.95rem] leading-snug text-abendsonne">
            Für dieses Datum sind erst wenige Veranstaltungen eingetragen – viele Veranstalter melden ihre Termine erst ein paar Wochen vorher. Die App
            sammelt jede Nacht neu, schau später nochmal rein.
          </p>
        )}
        {events?.length === 0 && !laedt && (
          <div className="rounded-3xl bg-flaeche-2 p-6 text-center">
            <p className="font-titel text-xl">Nichts gefunden</p>
            <p className="mt-2 text-gedaempft">Probier einen größeren Umkreis oder einen längeren Zeitraum.</p>
            <button type="button" onClick={() => f.oeffnen("weit")} className="mt-4 min-h-12 rounded-full bg-see px-5 font-semibold text-white">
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
              <EventListe
                // Kalenderblatt nur, wo die Überschrift keinen Tag nennt (Entfernung); bei „Läuft gerade“ sagt die Karte „läuft bis …“
                events={g.events}
                zeigeTag={sort === "naehe"}
                weitereTermine={weitere}
                // „Läuft gerade“ heißt: jetzt – dort zählt die Uhrzeit, nicht der erste Tag der Suche
                ab={g.laufend ? undefined : ab}
              />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
