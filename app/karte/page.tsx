"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LoaderCircle, X, Satellite, Map as KartenSymbol, Pointer, ZoomIn, List, Search, Tag, Sparkles, Globe, ListFilter } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { useEvents } from "@/lib/client/use-events";
import { useStunde } from "@/lib/client/use-stunde";
import { suchZeitraum, useSuche } from "@/lib/client/suche";
import { KartenAnsicht } from "@/components/KartenAnsicht";
import { EventKarte } from "@/components/EventKarte";
import { SuchFenster, SuchKarte, useSuchFensterZustand, type AbschnittId } from "@/components/SuchFenster";
import type { EventKurz } from "@/lib/event-typ";
import { imSuchgebiet } from "@/lib/suchgebiet";
import { termineZusammenfassenInReihenfolge } from "@/lib/client/termine-gruppieren";
import { nachErstemTag, wienTag } from "@/lib/datum";

const SATELLIT_SCHLUESSEL = "wiwl-karte-satellit";
const TIPP_SCHLUESSEL = "wiwl-karte-zahlen-tipp";
/** So viele Punkte lädt die Karte höchstens */
const MAX_KARTE = 2500;

// useSearchParams braucht eine Suspense-Grenze
export default function KartenSeite() {
  return (
    <Suspense fallback={null}>
      <KartenInhalt />
    </Suspense>
  );
}

function KartenInhalt() {
  const { bereit, startpunkt, setzeStartpunkt, einstellungen } = useApp();
  // Dieselbe Suche wie unter „Suchen“ (Filter in der Adresse, beim Wechsel gemerkt)
  const s = useSuche();
  const f = useSuchFensterZustand(s);
  // Ein ganzes Land/Bundesland gewählt → kein Kreis, das Gebiet zählt
  // (bei Suchtext „Überall“ gilt kein Umkreis – siehe useSuche → wirksam)
  const w = s.wirksam;
  const umkreisKm: number | null = w.radius === "alle" ? null : Number(w.radius) || 50;
  const [auswahl, setAuswahl] = useState<string[]>([]);
  // „alle“ = über den Knopf „N Veranstaltungen“ geöffnet (nächste zuerst), sonst ein Kreis/Punkt (nach Datum)
  const [alleListe, setAlleListe] = useState(false);
  const [punktWaehlen, setPunktWaehlen] = useState(false);
  const [hinweis, setHinweis] = useState<string | null>(null);
  // „Auf der Karte zeigen“ (von einer Veranstaltung aus): diese wird markiert und unten gezeigt
  const [fokus, setFokus] = useState<EventKurz | null>(null);
  // Gemerkte Kartenart (der Knopf wird erst nach dem Laden gezeigt – kein Unterschied zum Server-Bild)
  const [satellit, setSatellit] = useState(() => {
    try {
      return (
        typeof window !== "undefined" &&
        localStorage.getItem(SATELLIT_SCHLUESSEL) === "1"
      );
    } catch {
      return false;
    }
  });
  // Kurze Erklärung der Zahlen-Kreise, bis man zum ersten Mal einen angetippt hat
  const [tippGesehen, setTippGesehenRoh] = useState(() => {
    try {
      return typeof window === "undefined" || localStorage.getItem(TIPP_SCHLUESSEL) === "1";
    } catch {
      return true;
    }
  });
  const setTippGesehen = useCallback((v: boolean) => {
    setTippGesehenRoh(v);
    try {
      localStorage.setItem(TIPP_SCHLUESSEL, v ? "1" : "0");
    } catch {
      /* egal */
    }
  }, []);
  const satellitUmschalten = () => {
    setSatellit((v) => {
      try {
        localStorage.setItem(SATELLIT_SCHLUESSEL, v ? "0" : "1");
      } catch {
        /* egal */
      }
      return !v;
    });
  };

  const stunde = useStunde(); // Zeitraum neu rechnen, wenn die App über Nacht offen blieb
  const zeitraum = useMemo(() => (stunde ? suchZeitraum(s.zeit, s.datum, s.bisDatum) : null), [stunde, s.zeit, s.datum, s.bisDatum]);
  // Erster Tag der Suche – schon vorher Begonnenes zeigt die Liste mit diesem Tag (wie unter „Suchen“)
  const ab = zeitraum ? wienTag(zeitraum.von) : undefined;
  const abfrage = useMemo(() => {
    if (!bereit || !zeitraum) return null;
    const { von, bis } = zeitraum;
    return {
      lat: startpunkt.lat,
      lng: startpunkt.lng,
      radius: umkreisKm ?? ("alle" as const),
      von,
      bis,
      kat: w.kat,
      land: w.land,
      region: w.region,
      gratis: w.gratis,
      q: s.q,
      neu: w.neu,
      max: MAX_KARTE,
    };
  }, [bereit, zeitraum, startpunkt.lat, startpunkt.lng, umkreisKm, w, s.q]);
  const { events, laedt, fehler } = useEvents(abfrage);

  // Die Filter wirken schon auf dem Server – dazu die gezeigte Veranstaltung, auch wenn sie nicht in die Suche passt
  const liste = useMemo(() => {
    const l = events ?? [];
    return fokus && fokus.lat != null && !l.some((e) => e.id === fokus.id) ? [...l, fokus] : l;
  }, [events, fokus]);
  const anzahl = events?.length ?? 0;
  const gewaehlt = useMemo(() => {
    const ids = new Set(auswahl);
    // „Früher“ = erster Tag im gesuchten Zeitraum (eine Führung „seit 1. Jänner“ steht nicht vor allem anderen)
    const reihenfolge = ab ? nachErstemTag(ab) : (a: EventKurz, b: EventKurz) => a.beginn.localeCompare(b.beginn);
    return liste
      .filter((e) => ids.has(e.id))
      .sort((a, b) =>
        alleListe
          ? // wie in „Suchen“: auf ganze km gerundet nächste zuerst, bei gleicher Entfernung das frühere
            Math.round(a.entfernungKm ?? 9999) - Math.round(b.entfernungKm ?? 9999) || reihenfolge(a, b)
          : reihenfolge(a, b),
      );
  }, [liste, auswahl, alleListe, ab]);
  /** So viele Karten zeigt die Gesamtliste höchstens (sonst wird das Handy langsam) */
  const MAX_ALLE = 200;
  // Gleiche Veranstaltung an mehreren Tagen nur einmal, mit „+N weitere Termine“ (Schalter in „Suchen“/Einstellungen)
  const { liste: gewaehltSichtbar, weitere: weitereTermine } = useMemo(
    () =>
      einstellungen.termineZusammenfassen !== false
        ? termineZusammenfassenInReihenfolge(gewaehlt)
        : { liste: gewaehlt, weitere: undefined },
    [gewaehlt, einstellungen.termineZusammenfassen],
  );
  const mitte = useMemo(
    () => ({ lat: startpunkt.lat, lng: startpunkt.lng, name: startpunkt.name }),
    [startpunkt.lat, startpunkt.lng, startpunkt.name],
  );
  // Bei einer Gruppe merkt sich die Seite, wie man genau auf diese Punkte zoomt
  const [zoomen, setZoomen] = useState<(() => void) | null>(null);
  // Die Liste steht als „?liste=1“ in der Adresse: Zurück-Taste schließt sie,
  // und wer über die untere Leiste zur Karte zurückkommt (Adresse ohne „liste“), sieht sie nicht mehr
  const listeInAdresse = useSearchParams().has("liste");
  const selbstGeoeffnet = useRef(false);
  const listeSchliessen = useCallback(() => {
    setAuswahl([]);
    if (!new URLSearchParams(window.location.search).has("liste")) return;
    if (selbstGeoeffnet.current) {
      selbstGeoeffnet.current = false;
      window.history.back();
    } else {
      const p = new URLSearchParams(window.location.search);
      p.delete("liste");
      window.history.replaceState(null, "", `${window.location.pathname}${p.size ? `?${p}` : ""}`);
    }
  }, []);
  const waehle = useCallback((ids: string[], zoom?: () => void, alle = false) => {
    setAuswahl(ids);
    setAlleListe(alle);
    const p = new URLSearchParams(window.location.search);
    if (ids.length && !p.has("liste")) {
      p.set("liste", "1");
      window.history.pushState(null, "", `${window.location.pathname}?${p}`);
      selbstGeoeffnet.current = true;
    }
    setZoomen(() => zoom ?? null);
    if (zoom) setTippGesehen(true);
  }, [setTippGesehen]);

  const aktuellerStart = useRef(startpunkt);
  useEffect(() => {
    aktuellerStart.current = startpunkt;
  }, [startpunkt]);

  // Punkt auf der Karte gewählt → dort suchen, Ortsname nachladen
  const kartenTipp = useCallback(
    (lat: number, lng: number) => {
      if (!imSuchgebiet({ lat, lng }, 1)) {
        setHinweis("Bitte innerhalb der roten Linie tippen – nur dort sammelt die App Veranstaltungen.");
        return;
      }
      setHinweis(null);
      setPunktWaehlen(false);
      setAuswahl([]); // hier ist die Liste zu (Punkt wählen), darum ohne Verlaufs-Eintrag
      setzeStartpunkt({ art: "anders", name: "Gewählter Punkt", lat, lng });
      fetch(`/api/ort?rueck=1&lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`)
        .then((r) => r.json())
        .then((d: { name: string | null }) => {
          // Nur, wenn inzwischen kein anderer Startpunkt gewählt wurde (späte Antwort überschreibt sonst „Daheim“)
          const jetzt = aktuellerStart.current;
          if (d.name && jetzt.lat === lat && jetzt.lng === lng)
            setzeStartpunkt({ art: "anders", name: d.name, lat, lng });
        })
        .catch(() => {});
    },
    [setzeStartpunkt],
  );

  // „Auf der Karte zeigen“: /karte?zeige=<id> → Veranstaltung laden, markieren, unten zeigen
  const zeigeId = useSearchParams().get("zeige");
  useEffect(() => {
    if (!zeigeId) return;
    let ab = false;
    fetch(`/api/events?ids=${encodeURIComponent(zeigeId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { events?: EventKurz[] } | null) => {
        if (ab) return;
        // „zeige“ aus der Adresse nehmen – Zurück führt dann wieder zur Veranstaltung
        const p = new URLSearchParams(window.location.search);
        p.delete("zeige");
        window.history.replaceState({}, "", `${window.location.pathname}${p.size ? `?${p}` : ""}`);
        const e = d?.events?.[0];
        if (!e || e.lat == null || e.lng == null) return;
        setFokus(e);
        waehle([e.id]);
      })
      .catch(() => {});
    return () => {
      ab = true;
    };
  }, [zeigeId, waehle]);

  // Suche öffnen: eine offene Liste vorher schließen (sonst liegen zwei Verlaufs-Schritte übereinander)
  const sucheOeffnen = (a: AbschnittId | null) => {
    setFokus(null);
    setPunktWaehlen(false);
    if (selbstGeoeffnet.current && new URLSearchParams(window.location.search).has("liste")) {
      window.addEventListener("popstate", () => setTimeout(() => f.oeffnen(a), 0), { once: true });
      listeSchliessen();
    } else {
      listeSchliessen();
      f.oeffnen(a);
    }
  };
  const fussText = !events
    ? "Wird geladen …"
    : laedt
      ? "Wird gezählt …"
      : anzahl === 0
        ? "Nichts gefunden – trotzdem schließen"
        : `${anzahl >= MAX_KARTE ? `Über ${MAX_KARTE}` : anzahl} ${anzahl === 1 ? "Veranstaltung" : "Veranstaltungen"} auf der Karte zeigen`;

  // Anzahl auf der Karte – antippen zeigt alle als Liste (Michis Wunsch: statt einzeln die Kreise anzutippen)
  const zahlKnopf = () =>
    !fehler && !laedt && events && anzahl > 0 ? (
      <button
        type="button"
        data-tour="karte-zahl"
        onClick={() => waehle((events ?? []).map((e) => e.id), undefined, true)}
        className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-flaeche/90 px-4 text-[0.95rem] font-semibold shadow-md ring-1 ring-linie backdrop-blur hover:bg-see-zart"
      >
        <List className="h-5 w-5 shrink-0 text-see" />
        {`${anzahl >= MAX_KARTE ? `Über ${MAX_KARTE}` : anzahl} ${anzahl === 1 ? "Veranstaltung" : "Veranstaltungen"}`}
        <span className="rounded-full bg-see px-2.5 py-0.5 text-[0.85rem] text-auf-see">Liste</span>
      </button>
    ) : (
      <p className="inline-flex min-h-11 items-center gap-2 rounded-full bg-flaeche/90 px-3 py-1.5 text-[0.9rem] font-semibold shadow-md ring-1 ring-linie backdrop-blur">
        {fehler && !laedt ? (
          <button type="button" onClick={() => window.location.reload()} className="pointer-events-auto text-abendsonne">
            Laden hat nicht geklappt – antippen zum Neu-Laden
          </button>
        ) : laedt || !events ? (
          <>
            <LoaderCircle className="h-4 w-4 animate-spin" /> Wird geladen …
          </>
        ) : (
          <button type="button" onClick={() => sucheOeffnen("weit")} className="pointer-events-auto">
            Keine Veranstaltungen – größerer Umkreis oder Zeitraum?
          </button>
        )}
      </p>
    );

  return (
    <>
      <main
        className="fixed inset-x-0 top-0 overflow-hidden"
        style={{ bottom: "calc(4.25rem + env(safe-area-inset-bottom))" }}
      >
        {bereit && (
          <KartenAnsicht
            events={liste}
            mitte={mitte}
            umkreisKm={umkreisKm}
            onAuswahl={waehle}
            satellit={satellit}
            bevorzugt={s.kat}
            onKartenTipp={punktWaehlen ? kartenTipp : null}
            fokus={fokus && fokus.lat != null && fokus.lng != null ? { lat: fokus.lat, lng: fokus.lng } : null}
          />
        )}

        {/* Oben über der Karte: dieselbe „Deine Suche“ wie unter „Suchen“ */}
        <div data-tour="karte-filter" className="pointer-events-none absolute inset-x-0 top-0 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          {punktWaehlen ? (
            <div className="pointer-events-auto mx-4 flex items-center gap-3 rounded-3xl bg-abendsonne p-3 pl-4 text-white shadow-lg">
              <Pointer className="h-6 w-6 shrink-0" />
              <p className="flex-1 text-[1.05rem] font-semibold leading-snug">
                {hinweis ?? "Tippe innerhalb der roten Linie auf den gewünschten Ort."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setPunktWaehlen(false);
                  setHinweis(null);
                }}
                className="min-h-12 shrink-0 rounded-full bg-white/20 px-4 font-semibold"
              >
                Abbrechen
              </button>
            </div>
          ) : (
            <>
              {/* Kompakt (eine Zeile, leicht durchsichtig) – verdeckt möglichst wenig von der Karte */}
              <div className="pointer-events-auto px-4">
                <SuchKarte suche={s} oeffnen={() => sucheOeffnen(null)} schwebend kompakt />
              </div>
              {/* Anzahl + was die Zeile nicht zeigt (Suchtext, Nur gratis, Nur neue) – alles in einer Reihe */}
              <div className="mt-2 flex flex-wrap items-start gap-2 px-4">
                {zahlKnopf()}
                  {s.q && (
                    <span className="pointer-events-auto flex min-h-11 max-w-full items-center rounded-full bg-flaeche/90 pl-3.5 text-[0.95rem] font-semibold shadow-md ring-1 ring-linie backdrop-blur">
                      <Search aria-hidden className="mr-1.5 h-4 w-4 shrink-0 text-see" />
                      <span className="max-w-[9rem] truncate">„{s.q}“</span>
                      {/* Antippen: überall ↔ nur in der Auswahl */}
                      <button
                        type="button"
                        onClick={() => s.setzeModus(s.nurAuswahl ? "ueberall" : "auswahl")}
                        aria-label={s.nurAuswahl ? "Nur in deiner Auswahl – antippen für überall" : "Überall – antippen für nur in deiner Auswahl"}
                        className="ml-1.5 flex min-h-9 items-center gap-1 rounded-full bg-see-zart px-2.5 text-[0.85rem] text-see"
                      >
                        {s.nurAuswahl ? <ListFilter aria-hidden className="h-4 w-4" /> : <Globe aria-hidden className="h-4 w-4" />}
                        {s.nurAuswahl ? "Auswahl" : "Überall"}
                      </button>
                      <button type="button" onClick={() => s.setze({ q: null })} className="flex h-11 w-10 items-center justify-center" aria-label="Suchtext entfernen">
                        <X aria-hidden className="h-4 w-4 shrink-0" />
                      </button>
                    </span>
                  )}
                  {s.gratis && (
                    <button
                      type="button"
                      onClick={() => s.setze({ gratis: null })}
                      className="pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-full bg-flaeche/95 px-3.5 text-[0.95rem] font-semibold shadow-md ring-1 ring-linie backdrop-blur"
                    >
                      <Tag aria-hidden className="h-4 w-4 text-see" /> Nur gratis <X className="h-4 w-4" aria-label="Filter entfernen" />
                    </button>
                  )}
                  {!!s.neu && (
                    <button
                      type="button"
                      onClick={() => s.setze({ neu: null })}
                      className="pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-full bg-flaeche/95 px-3.5 text-[0.95rem] font-semibold shadow-md ring-1 ring-linie backdrop-blur"
                    >
                      <Sparkles aria-hidden className="h-4 w-4 text-abendsonne" /> {s.neu === "nacht" ? "Neu seit heute Nacht" : "Nur neue"} <X className="h-4 w-4" aria-label="Filter entfernen" />
                    </button>
                  )}
              </div>
              {bereit && !tippGesehen && !fokus && events && anzahl > 0 && (
                <div className="pointer-events-auto mx-4 mt-2 flex max-w-sm items-start gap-2 rounded-2xl bg-flaeche/95 p-3 text-[0.95rem] shadow-md ring-1 ring-linie backdrop-blur">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-see/70 text-[0.8rem] font-bold text-white ring-2 ring-white">
                    12
                  </span>
                  <p className="flex-1 leading-snug">
                    Die <strong>Zahl im Kreis</strong> sagt, wie viele Veranstaltungen dort sind. Antippen zeigt sie als Liste.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTippGesehen(true)}
                    aria-label="Hinweis schließen"
                    className="-m-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Umschalter Karte / Satellit */}
        {bereit && (
          <button
            type="button"
            onClick={satellitUmschalten}
            aria-label={
              satellit ? "Normale Karte zeigen" : "Satellitenbild zeigen"
            }
            className="absolute bottom-4 left-4 flex min-h-12 items-center gap-2 rounded-full bg-flaeche/95 px-4 text-[0.95rem] font-semibold text-foreground shadow-md ring-1 ring-linie backdrop-blur"
          >
            {satellit ? (
              <KartenSymbol className="h-5 w-5 text-see" />
            ) : (
              <Satellite className="h-5 w-5 text-see" />
            )}
            {satellit ? "Karte" : "Satellit"}
          </button>
        )}

        {/* Schnellknopf über Plus/Minus: gleich einen Punkt auf der Karte antippen */}
        {bereit && (
          <button
            type="button"
            onClick={() => {
              listeSchliessen();
              setHinweis(null);
              setFokus(null);
              setPunktWaehlen((v) => !v);
            }}
            aria-pressed={punktWaehlen}
            aria-label={punktWaehlen ? "Punkt wählen abbrechen" : "Ort auf der Karte antippen"}
            className={`absolute bottom-[9.25rem] right-[10px] flex w-[44px] flex-col items-center gap-0.5 rounded-2xl py-2 text-[0.7rem] font-bold leading-none shadow-md ring-1 transition-colors ${
              punktWaehlen ? "bg-abendsonne text-white ring-abendsonne" : "bg-flaeche/95 text-see ring-linie backdrop-blur"
            }`}
          >
            <Pointer className="h-6 w-6" />
            {punktWaehlen ? "Stopp" : "Ort"}
          </button>
        )}

        {/* Ausgewählte Veranstaltung(en) unten */}
        {listeInAdresse && gewaehlt.length > 0 && (
          <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[80%] flex-col overflow-hidden rounded-t-3xl bg-background shadow-[0_-8px_30px_rgba(0,0,0,0.25)]">
            {/* Kopf: fest und undurchsichtig – nur die Liste darunter scrollt */}
            <div className="shrink-0 border-b border-linie px-4 pb-2 pt-1.5">
              <div className="mx-auto mb-1 h-1.5 w-12 rounded-full bg-linie" />
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 truncate font-titel text-xl leading-tight">
                  {alleListe
                    ? `${gewaehlt.length} ${gewaehlt.length === 1 ? "Veranstaltung" : "Veranstaltungen"}`
                    : gewaehlt.length === 1
                      ? fokus?.id === gewaehlt[0].id
                        ? "Hier ist es"
                        : "Hier ist was los"
                      : `${gewaehlt.length} Veranstaltungen`}
                </p>
                <button
                  type="button"
                  onClick={listeSchliessen}
                  aria-label="Schließen"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-flaeche-2"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
              {alleListe && (
                <p className="text-[0.9rem] text-gedaempft">Alle im Umkreis von {startpunkt.name} – die nächstgelegenen zuerst</p>
              )}
              {zoomen && gewaehlt.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    zoomen();
                    listeSchliessen();
                  }}
                  className="mt-1 flex min-h-11 items-center gap-2 rounded-full bg-see-zart px-4 text-[0.95rem] font-semibold text-see"
                >
                  <ZoomIn className="h-5 w-5 shrink-0" /> Auf der Karte zeigen
                </button>
              )}
            </div>
            <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">
              {(alleListe ? gewaehltSichtbar.slice(0, MAX_ALLE) : gewaehltSichtbar).map((e, i) => (
                <EventKarte key={e.id} event={e} index={i} ansicht="liste" mitBild weitere={weitereTermine?.get(e.id)} ab={ab} />
              ))}
              {alleListe && gewaehltSichtbar.length > MAX_ALLE && (
                <li className="rounded-2xl bg-flaeche-2 p-4 text-[0.95rem] text-gedaempft">
                  Hier die nächsten {MAX_ALLE}. Für alle {gewaehlt.length}: Umkreis oder Zeitraum oben kleiner machen – oder unter „Suchen“.
                </li>
              )}
            </ul>
          </div>
        )}
      </main>

      {/* Fenster „Deine Suche“ – dasselbe wie unter „Suchen“ */}
      <SuchFenster
        suche={s}
        zustand={f}
        fussText={fussText}
        laedt={laedt || !events}
        woZusatz={
          <button
            type="button"
            onClick={() => {
              f.schliessen();
              setPunktWaehlen(true);
            }}
            className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-2xl bg-flaeche-2 px-3 text-left font-semibold ring-1 ring-linie"
          >
            <Pointer aria-hidden className="h-5 w-5 shrink-0 text-see" /> Auf der Karte antippen
          </button>
        }
      />
    </>
  );
}
