"use client";

// Suchfeld der Seite „Suchen“. Antippen öffnet einen eigenen Such-Bildschirm über die ganze Höhe:
// ab 2 Buchstaben erscheinen passende Veranstaltungen (Titel-Anfang zuerst) mit Trefferzahl.
// Beim Scrollen der Liste geht die Tastatur weg, die Treffer bleiben. Zurück-Taste schließt die Suche.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, List, LoaderCircle, MapPin, Mic, Search, Sparkles, X } from "lucide-react";
import type { EventKurz, NeuWahl } from "@/lib/event-typ";
import { laeuftBisText, tagText, wannKurz, wienTag } from "@/lib/datum";
import { useApp } from "@/lib/client/app-zustand";
import { KategorieBild } from "@/components/KategorieBild";
import { ModusWahl } from "@/components/SuchFenster";

// ── Spracheingabe: Chrome am Handy kann Sprache in Text umwandeln (eingebaut, gratis) ──
interface Spracherkennung {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
function spracherkennung(): (new () => Spracherkennung) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Spracherkennung; webkitSpeechRecognition?: new () => Spracherkennung };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
/** Klingt nach einer Frage an die KI (statt nach einem Suchwort)? */
const istFrage = (t: string) => /\?\s*$/.test(t) || t.trim().split(/\s+/).length >= 3;

/** Antwort des KI-Assistenten */
interface KiAntwort {
  frage: string;
  antwort?: string;
  events?: EventKurz[];
  anzahl?: number;
  uebernahme?: Record<string, string | null>;
  ort?: { name: string; lat: number; lng: number } | null;
  fehler?: string;
}

/** Kleines Chrome-Symbol (Michi: „kannst gern das Chrome-Symbol verwenden“) */
function ChromeSymbol({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={className}>
      <path fill="#DB4437" d="M24 4a20 20 0 0 1 17.32 10H24a10 10 0 0 0-9.33 6.4L8.1 9.9A20 20 0 0 1 24 4Z" />
      <path fill="#0F9D58" d="M8.1 9.9l6.57 10.5A10 10 0 0 0 24 34l-6.5 9.03A20 20 0 0 1 8.1 9.9Z" />
      <path fill="#F4B400" d="M41.32 14A20 20 0 0 1 17.5 43.03L24 34a10 10 0 0 0 8.66-15L41.32 14Z" />
      <circle cx="24" cy="24" r="8" fill="#fff" />
      <circle cx="24" cy="24" r="6.2" fill="#4285F4" />
    </svg>
  );
}

const MAX_LADEN = 500;
const MAX_ZEIGEN = 150;
const BEISPIELE = ["Advent", "Krampus", "Kirchtag", "Silvester", "Konzert", "Markt", "Schlager", "Fasching"];
const MARKE = "#suche";

function escape(t: string) {
  return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Gefundenen Teil im Titel hervorheben. */
function Markiert({ text, suche }: { text: string; suche: string }) {
  const teile = text.split(new RegExp(`(${escape(suche)})`, "gi"));
  return (
    <>
      {teile.map((t, i) =>
        t.toLowerCase() === suche.toLowerCase() ? (
          <mark key={i} className="rounded bg-see-zart px-0.5 text-see">
            {t}
          </mark>
        ) : (
          <span key={i}>{t}</span>
        )
      )}
    </>
  );
}

export function SuchFeld({
  wert,
  suchen,
  lat,
  lng,
  radius,
  filter,
  zusatz,
  kopfRef,
  nurAuswahl = false,
  setzeModus,
  uebernehmen,
  datumBereich,
}: {
  /** Aktuell angewendeter Suchbegriff */
  wert: string;
  /** Suchbegriff auf die Liste anwenden (leer = Suche löschen) */
  suchen: (text: string) => void;
  lat: number;
  lng: number;
  radius: number | "alle";
  /** Aktive Filter der Liste – die Vorschläge zählen mit denselben, damit „N Treffer" zur Liste passt */
  filter?: { kat: string[]; land: string[]; region: string[]; gratis: boolean; neu?: NeuWahl };
  /** Läuft unter dem Suchfeld mit (z. B. Zeile „Deine Auswahl“) */
  zusatz?: ReactNode;
  /** Der mitlaufende Kopf (zum Messen seiner Höhe) */
  kopfRef?: Ref<HTMLDivElement>;
  /** Suchtext nur in der eingestellten Suche (sonst überall – Standard) */
  nurAuswahl?: boolean;
  setzeModus?: (m: "ueberall" | "auswahl") => void;
  /** Vorschlag der KI als Suche übernehmen (Adress-Angaben; ggf. anderer Ort) */
  uebernehmen?: (angaben: Record<string, string | null>, ort: { name: string; lat: number; lng: number } | null) => void;
  /** Selbst gewähltes Datum (ISO von/bis + Text „7.–9. Mai“): Vorschläge nur dafür statt für 12 Monate */
  datumBereich?: { von: string; bis: string; text: string } | null;
}) {
  const { api, startpunkt } = useApp();
  const [text, setText] = useState(wert);
  const [offen, setOffen] = useState(false);
  const [vorschlaege, setVorschlaege] = useState<{ fuer: string; events: EventKurz[]; fehler?: boolean } | null>(null);
  const [laedt, setLaedt] = useState(false);
  const eingabe = useRef<HTMLInputElement>(null);
  const nachDemSchliessen = useRef<(() => void) | null>(null);
  const sauber = text.trim();
  const genug = sauber.length >= 2;
  // „Überall“: Vorschläge ohne Umkreis und Filter (wie die Liste danach)
  const radiusWirksam = nurAuswahl ? radius : "alle";
  const filterText = filter && nurAuswahl
    ? new URLSearchParams({
        ...(filter.kat.length ? { kat: filter.kat.join(",") } : {}),
        ...(filter.land.length ? { land: filter.land.join(",") } : {}),
        ...(filter.region.length ? { region: filter.region.join(",") } : {}),
        ...(filter.gratis ? { gratis: "1" } : {}),
        ...(filter.neu ? { neu: String(filter.neu) } : {}),
      }).toString()
    : "";

  // Vorschläge laden (kurz warten, bis man fertig getippt hat; alte Anfragen abbrechen)
  const datumVon = datumBereich?.von ?? "";
  const datumBis = datumBereich?.bis ?? "";
  useEffect(() => {
    if (!genug) return;
    const abbruch = new AbortController();
    const t = setTimeout(() => {
      setLaedt(true);
      const jetzt = new Date();
      const p = new URLSearchParams({
        lat: String(lat),
        lng: String(lng),
        radius: String(radiusWirksam),
        // Gewähltes Datum gilt auch hier – sonst passt die Trefferzahl nicht zur Liste danach
        von: datumVon || jetzt.toISOString(),
        bis: datumBis || new Date(jetzt.getTime() + 365 * 86_400_000).toISOString(),
        q: sauber,
        max: String(MAX_LADEN),
      });
      fetch(`/api/events?${p}${filterText ? `&${filterText}` : ""}`, { signal: abbruch.signal })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.json();
        })
        .then((d: { events?: EventKurz[] }) => setVorschlaege({ fuer: sauber, events: d.events ?? [] }))
        .catch(() => !abbruch.signal.aborted && setVorschlaege({ fuer: sauber, events: [], fehler: true }))
        .finally(() => !abbruch.signal.aborted && setLaedt(false));
    }, 250);
    return () => {
      clearTimeout(t);
      abbruch.abort();
    };
  }, [sauber, genug, lat, lng, radiusWirksam, filterText, datumVon, datumBis]);

  // ── KI-Assistent ──
  const [ki, setKi] = useState<KiAntwort | null>(null);
  const [kiLaedt, setKiLaedt] = useState(false);
  const kiAbbruch = useRef<AbortController | null>(null);
  const frageKi = useCallback(
    (frage: string) => {
      const f = frage.trim();
      if (f.length < 3) return;
      kiAbbruch.current?.abort();
      const ab = new AbortController();
      kiAbbruch.current = ab;
      setKiLaedt(true);
      setKi({ frage: f });
      api("/api/assistent", {
        method: "POST",
        body: JSON.stringify({ frage: f, lat, lng, ort: startpunkt.name }),
        signal: ab.signal,
      })
        .then(async (r) => {
          const d = (await r.json().catch(() => ({}))) as Omit<KiAntwort, "frage">;
          setKi({ frage: f, ...(r.ok ? d : { fehler: d.fehler ?? "Die KI hat gerade nicht geantwortet." }) });
        })
        .catch(() => !ab.signal.aborted && setKi({ frage: f, fehler: "Keine Verbindung – bitte gleich nochmal probieren." }))
        .finally(() => !ab.signal.aborted && setKiLaedt(false));
    },
    [api, lat, lng, startpunkt.name]
  );
  // Neuer Text → alte KI-Antwort passt nicht mehr (nicht mehr zeigen)
  const kiJetzt = ki && (ki.frage === sauber || kiLaedt) ? ki : null;

  // ── Spracheingabe ──
  const [kannSprechen, setKannSprechen] = useState(false);
  const [hoert, setHoert] = useState(false);
  const [sprachHinweis, setSprachHinweis] = useState<string | null>(null);
  const erkennung = useRef<Spracherkennung | null>(null);
  useEffect(() => {
    // Erst nach dem Laden prüfen (Server kennt kein Mikrofon) – sonst passt das erste Bild nicht
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKannSprechen(!!spracherkennung());
  }, []);
  const zuhoeren = () => {
    const SR = spracherkennung();
    if (!SR) return;
    if (hoert) {
      erkennung.current?.stop();
      return;
    }
    oeffnen();
    eingabe.current?.blur(); // Tastatur weg, solange gesprochen wird
    const r = new SR();
    r.lang = "de-AT";
    r.interimResults = true;
    r.maxAlternatives = 1;
    let gesagt = "";
    r.onresult = (ev) => {
      gesagt = Array.from(ev.results)
        .map((x) => x[0].transcript)
        .join("")
        .trim();
      setText(gesagt);
    };
    r.onerror = (ev) => {
      setSprachHinweis(
        ev.error === "not-allowed" || ev.error === "service-not-allowed"
          ? "Das Mikrofon ist nicht erlaubt. Bitte beim Schloss-Symbol oben im Browser das Mikrofon erlauben."
          : ev.error === "no-speech"
            ? "Ich habe nichts gehört – bitte nochmal antippen und sprechen."
            : "Die Spracheingabe hat gerade nicht geklappt."
      );
    };
    r.onend = () => {
      setHoert(false);
      erkennung.current = null;
      // Ganze Frage gesprochen → gleich die KI fragen
      if (gesagt && istFrage(gesagt)) frageKi(gesagt);
    };
    setSprachHinweis(null);
    setHoert(true);
    erkennung.current = r;
    try {
      r.start();
    } catch {
      setHoert(false);
    }
  };
  useEffect(() => () => erkennung.current?.stop(), []);

  // Sortieren: Titel beginnt mit dem Begriff → ein Wort im Titel beginnt so → Titel enthält ihn → nur Ort/Beschreibung
  const liste = useMemo(() => {
    if (!vorschlaege || !genug) return [];
    const wortAnfang = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(vorschlaege.fuer)}`, "iu");
    const klein = vorschlaege.fuer.toLowerCase();
    const rang = (e: EventKurz) => {
      const t = e.titel.toLowerCase();
      if (t.startsWith(klein)) return 0;
      if (wortAnfang.test(e.titel)) return 1;
      if (t.includes(klein)) return 2;
      return 3;
    };
    return [...vorschlaege.events].sort((a, b) => rang(a) - rang(b) || a.beginn.localeCompare(b.beginn));
  }, [vorschlaege, genug]);

  // Such-Bildschirm öffnen: Eintrag im Verlauf, damit die Zurück-Taste ihn schließt
  const oeffnen = () => {
    if (offen) return;
    setOffen(true);
    if (window.location.hash !== MARKE) window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${MARKE}`);
  };
  const schliessen = useCallback((danach?: () => void) => {
    eingabe.current?.blur();
    if (window.location.hash === MARKE) {
      nachDemSchliessen.current = danach ?? null;
      window.history.back(); // → popstate schließt
    } else {
      setOffen(false);
      if (danach) danach();
      else setText(wert);
    }
  }, [wert]);
  useEffect(() => {
    const zurueck = () => {
      if (window.location.hash === MARKE) return;
      setOffen(false);
      const danach = nachDemSchliessen.current;
      nachDemSchliessen.current = null;
      if (danach) danach();
      // Ohne „Als Liste": wieder den angewendeten Begriff zeigen – sonst stünde ein Wort im Feld, nach dem die Liste nicht filtert
      else setText(wert);
    };
    window.addEventListener("popstate", zurueck);
    return () => window.removeEventListener("popstate", zurueck);
  }, [wert]);

  const anwenden = (t: string) => schliessen(() => suchen(t.trim()));
  const aktuell = vorschlaege?.fuer === sauber;
  const anzahl = aktuell ? liste.length : null;
  const umkreisText = !nurAuswahl ? "überall, alle Themen" : radius === "alle" ? "in deiner Auswahl" : `bis ${radius} km, in deiner Auswahl`;
  const googleLink = `https://www.google.com/search?q=${encodeURIComponent(sauber)}`;
  // Erster Tag der Vorschläge: schon vorher Begonnenes heißt dann „läuft bis …“ statt „Do 1. Jänner“
  const abTag = datumVon ? wienTag(new Date(datumVon)) : undefined;

  return (
    <div
      ref={kopfRef}
      className={
        offen
          ? "fixed inset-0 z-[60] flex flex-col bg-background"
          : "sticky top-0 z-30 -mx-5 mt-2 bg-background px-5 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]"
      }
    >
      {/* Kopf: (im Such-Bildschirm mit Zurück-Pfeil) + Eingabefeld */}
      <div className={offen ? "flex items-center gap-2 border-b border-linie px-3 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]" : ""}>
        {offen && (
          <button
            type="button"
            onClick={() => schliessen()}
            aria-label="Suche schließen"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-flaeche-2"
          >
            <ArrowLeft className="h-6 w-6" />
          </button>
        )}
        <form
          className="min-w-0 flex-1"
          onSubmit={(ev) => {
            ev.preventDefault();
            // Lupe auf der Tastatur: nur Tastatur weg, im Such-Bildschirm bei den Treffern bleiben.
            // In die normale Liste geht es mit „Als Liste“.
            if (offen) eingabe.current?.blur();
            else anwenden(text);
          }}
        >
          <label className="flex min-h-14 items-center gap-3 rounded-2xl bg-flaeche px-4 shadow-karte ring-1 ring-linie focus-within:ring-2 focus-within:ring-see">
            <Search aria-hidden className="h-6 w-6 shrink-0 text-gedaempft" />
            <input
              ref={eingabe}
              value={text}
              onChange={(ev) => setText(ev.target.value)}
              onFocus={oeffnen}
              placeholder="z. B. Kirchtag, Advent, Spittal …"
              aria-label="Suchbegriff"
              enterKeyHint="search"
              autoComplete="off"
              className="h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-gedaempft"
            />
            {laedt && genug && <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-gedaempft" />}
            {kannSprechen && (
              <button
                type="button"
                onClick={zuhoeren}
                aria-label={hoert ? "Zuhören beenden" : "Mit der Stimme suchen oder die KI fragen"}
                aria-pressed={hoert}
                className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${hoert ? "bg-abendsonne text-white" : "bg-see-zart text-see"}`}
              >
                {hoert && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-abendsonne/40" />}
                <Mic className="relative h-5 w-5" />
              </button>
            )}
            {text && (
              <button
                type="button"
                aria-label="Suchbegriff löschen"
                onClick={() => {
                  setText("");
                  setVorschlaege(null);
                  // Angewendeten Begriff löschen: erst den Such-Bildschirm über den Verlauf schließen,
                  // sonst holt die Zurück-Taste die alte Suche wieder
                  if (wert) schliessen(() => suchen(""));
                  else eingabe.current?.focus();
                }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-flaeche-2"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </label>
        </form>
      </div>
      {/* Über dem Inhalt (absolut) – würde sie den Inhalt verschieben, springt die Seite beim Scrollen hin und her */}
      {!offen && zusatz && <div className="absolute inset-x-0 top-full px-5">{zusatz}</div>}

      {offen && (
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom))]"
          // Beim Wischen durch die Treffer geht die Tastatur weg – die Liste bleibt
          onTouchMove={() => eingabe.current?.blur()}
          onWheel={() => eingabe.current?.blur()}
        >
          {!genug ? (
            <div className="px-4 py-5">
              {hoert ? (
                <p className="flex items-center gap-3 rounded-2xl bg-abendsonne-zart p-4 text-lg font-semibold text-abendsonne" aria-live="polite">
                  <Mic className="h-6 w-6 shrink-0 animate-pulse" /> Ich höre zu … sag ein Wort oder stell eine Frage.
                </p>
              ) : (
                <p className="text-lg text-gedaempft">Tipp ein paar Buchstaben – schon beim Tippen erscheinen passende Veranstaltungen.</p>
              )}
              {sprachHinweis && <p className="mt-3 rounded-2xl bg-abendsonne-zart p-3 text-abendsonne">{sprachHinweis}</p>}
              {kannSprechen && !hoert && (
                <p className="mt-4 flex items-start gap-2 rounded-2xl bg-see-zart p-3 text-[0.95rem] text-see">
                  <Mic aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
                  <span>
                    Oder tipp aufs <strong>Mikrofon</strong> und frag die KI, z. B. „Wo gibt&apos;s am Wochenende Schlager?“ oder „Was ist am 26. Dezember in
                    Salzburg los?“
                  </span>
                </p>
              )}
              <p className="mt-5 text-[0.9rem] font-semibold text-gedaempft">Zum Beispiel:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {BEISPIELE.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setText(b)}
                    className="min-h-12 rounded-full bg-flaeche px-4 font-semibold ring-1 ring-linie hover:bg-see-zart"
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Trefferzahl + in die Liste übernehmen – bleibt beim Scrollen oben */}
              <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-linie bg-background/95 px-4 py-3 backdrop-blur">
                <p className="min-w-0 flex-1 leading-tight" aria-live="polite">
                  {anzahl == null ? (
                    <span className="flex items-center gap-2 text-gedaempft">
                      <LoaderCircle className="h-5 w-5 animate-spin" /> Wird gesucht …
                    </span>
                  ) : (
                    <>
                      <strong className="font-titel text-[1.35rem]">
                        {anzahl >= MAX_LADEN ? `über ${MAX_LADEN}` : anzahl} {anzahl === 1 ? "Treffer" : "Treffer"}
                      </strong>
                      <span className="block text-[0.88rem] text-gedaempft">
                        {datumBereich ? datumBereich.text : "nächste 12 Monate"} · {umkreisText}
                      </span>
                    </>
                  )}
                </p>
                {!!anzahl && (
                  <button
                    type="button"
                    onClick={() => anwenden(sauber)}
                    className="flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-see px-4 font-semibold text-white"
                  >
                    <List className="h-5 w-5" /> Als Liste
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-3 px-4 pt-3">
                {setzeModus && <ModusWahl nurAuswahl={nurAuswahl} setzeModus={setzeModus} />}
                {sprachHinweis && <p className="rounded-2xl bg-abendsonne-zart p-3 text-abendsonne">{sprachHinweis}</p>}
                {kiJetzt ? (
                  <KiKarte
                    ki={kiJetzt}
                    laedt={kiLaedt}
                    googleLink={googleLink}
                    nochmal={() => frageKi(sauber)}
                    alsListe={
                      uebernehmen && kiJetzt.uebernahme
                        ? () => {
                            const u = kiJetzt.uebernahme!;
                            const o = kiJetzt.ort ?? null;
                            schliessen(() => uebernehmen(u, o));
                          }
                        : undefined
                    }
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => frageKi(sauber)}
                    className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left font-semibold ring-1 transition-colors ${
                      istFrage(sauber) ? "bg-see text-white ring-see shadow" : "bg-flaeche text-see ring-linie hover:bg-see-zart"
                    }`}
                  >
                    <Sparkles aria-hidden className="h-6 w-6 shrink-0" />
                    <span className="min-w-0 flex-1 leading-snug">
                      KI fragen: <span className="font-normal">„{sauber}“</span>
                    </span>
                  </button>
                )}
              </div>

              {anzahl === 0 && vorschlaege?.fehler && (
                <p className="px-4 py-5 text-lg text-abendsonne">Die Suche hat gerade nicht geklappt. Bitte gleich nochmal probieren.</p>
              )}
              {anzahl === 0 && !vorschlaege?.fehler && (
                <p className="px-4 py-5 text-lg text-gedaempft">
                  {istFrage(sauber)
                    ? "Kein Titel passt wörtlich – für ganze Fragen am besten die KI oben fragen."
                    : nurAuswahl
                      ? `Nichts mit „${sauber}“ in deiner Auswahl. Tipp oben auf „Überall“ oder probier ein anderes Wort.`
                      : `Nichts mit „${sauber}“ gefunden. Probier ein anderes Wort – oder such im Internet.`}
                </p>
              )}
              {aktuell && (
                <ul>
                  {liste.slice(0, MAX_ZEIGEN).map((e) => (
                    <li key={e.id}>
                      <Link href={`/event/${e.id}`} className="flex items-center gap-3 border-b border-linie/60 px-4 py-3 hover:bg-flaeche-2">
                        <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl">
                          <KategorieBild kategorie={e.kategorien[0] ?? "sonstiges"} className="h-full w-full" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[1.05rem] font-semibold leading-snug">
                            <Markiert text={e.titel} suche={sauber} />
                          </span>
                          <span className="mt-0.5 flex items-center gap-1 truncate text-[0.88rem] text-gedaempft">
                            <CalendarDays className="h-4 w-4 shrink-0" /> {wannKurz(e, abTag)}
                          </span>
                          <span className="flex items-center gap-1 text-[0.88rem] text-gedaempft">
                            <MapPin className="h-4 w-4 shrink-0" /> <span className="truncate">{e.ortName}</span>
                            {e.entfernungKm != null && <span className="shrink-0">· {Math.round(e.entfernungKm)} km</span>}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {aktuell && liste.length > MAX_ZEIGEN && (
                <button type="button" onClick={() => anwenden(sauber)} className="min-h-14 w-full px-4 text-left font-semibold text-see">
                  … und {liste.length - MAX_ZEIGEN} weitere – alle als Liste zeigen
                </button>
              )}
              {/* Nicht dabei? → im Internet weitersuchen (Michi: „live auf Google“) */}
              {aktuell && (
                <div className="px-4 pt-4">
                  <GoogleKnopf link={googleLink} text={sauber} />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** „Bei Google suchen“ – öffnet die Google-Suche in Chrome (für alles, was die App nicht kennt) */
function GoogleKnopf({ link, text }: { link: string; text: string }) {
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-flaeche px-4 font-semibold ring-1 ring-linie hover:bg-see-zart"
    >
      <ChromeSymbol className="h-7 w-7 shrink-0" />
      <span className="min-w-0 flex-1 leading-snug">
        Bei Google suchen
        <span className="block truncate text-[0.88rem] font-normal text-gedaempft">„{text}“ im Internet</span>
      </span>
    </a>
  );
}

/** Tag einer Veranstaltung in der KI-Antwort – schon vorher Begonnenes (ganzjährige Führung) als „läuft bis …“ */
function kiTag(e: EventKurz, ab?: string): string {
  const bezug = ab ?? wienTag(new Date());
  return e.ende && wienTag(new Date(e.beginn)) < bezug && wienTag(new Date(e.ende)) >= bezug ? laeuftBisText({ ...e, ende: e.ende }, bezug) : tagText(e.beginn);
}

/** Antwort des KI-Assistenten mit den genannten Veranstaltungen */
function KiKarte({
  ki,
  laedt,
  googleLink,
  nochmal,
  alsListe,
}: {
  ki: KiAntwort;
  laedt: boolean;
  googleLink: string;
  nochmal: () => void;
  alsListe?: () => void;
}) {
  return (
    <section aria-live="polite" className="overflow-hidden rounded-3xl bg-see-zart ring-1 ring-see/30">
      <p className="flex items-center gap-2 px-4 pt-3 text-[0.9rem] font-bold text-see">
        <Sparkles aria-hidden className="h-5 w-5" /> KI-Assistent
      </p>
      {laedt ? (
        <p className="flex items-center gap-3 px-4 pb-4 pt-2 text-lg">
          <LoaderCircle className="h-6 w-6 shrink-0 animate-spin text-see" /> Ich schaue nach …
        </p>
      ) : ki.fehler ? (
        <div className="px-4 pb-4 pt-2">
          <p className="text-lg text-abendsonne">{ki.fehler}</p>
          <button type="button" onClick={nochmal} className="mt-2 min-h-11 font-semibold text-see">
            Nochmal fragen
          </button>
        </div>
      ) : (
        <>
          <p className="px-4 pb-3 pt-1.5 text-[1.08rem] leading-relaxed">{ki.antwort}</p>
          {!!ki.events?.length && (
            <ul className="bg-background/70">
              {ki.events.map((e) => (
                <li key={e.id}>
                  <Link href={`/event/${e.id}`} className="flex items-center gap-3 border-t border-linie/60 px-4 py-2.5 hover:bg-flaeche-2">
                    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xl">
                      <KategorieBild kategorie={e.kategorien[0] ?? "sonstiges"} className="h-full w-full" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-semibold leading-snug">{e.titel}</span>
                      <span className="block truncate text-[0.88rem] text-gedaempft">
                        {kiTag(e, ki.uebernahme?.datum ?? undefined)} · {e.ortName}
                        {e.entfernungKm != null ? ` · ${Math.round(e.entfernungKm)} km` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2 p-3">
            {alsListe && !!ki.anzahl && (
              <button
                type="button"
                onClick={alsListe}
                className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-see px-4 font-semibold text-white shadow"
              >
                <List className="h-5 w-5" /> {ki.anzahl > 1 ? `Alle ${ki.anzahl >= 150 ? "passenden" : ki.anzahl} als Liste zeigen` : "Als Liste zeigen"}
              </button>
            )}
            {!ki.anzahl && <GoogleKnopf link={googleLink} text={ki.frage} />}
          </div>
        </>
      )}
    </section>
  );
}
