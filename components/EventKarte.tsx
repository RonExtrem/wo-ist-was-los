"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { MapPin, TriangleAlert, Clock, CalendarDays, CalendarClock, ChevronDown } from "lucide-react";
import type { EventKurz } from "@/lib/event-typ";
import { LAENDER } from "@/lib/event-typ";
import type { Ansicht } from "@/lib/client/app-zustand";
import { kalenderblatt, laengerLaufend, laeuftBisText, laeuftGerade, tagText, wienTag, zeitText } from "@/lib/datum";
import { KategorieBild, kategorieInfo } from "./KategorieBild";
import { HerzKnopf } from "./HerzKnopf";

function Bild({ event, kat, className }: { event: EventKurz; kat: string; className: string }) {
  const [kaputt, setKaputt] = useState(false);
  if (!event.bildUrl || kaputt) return <KategorieBild kategorie={kat} className={className} />;
  return (
    // Foto direkt von der Originalseite (verlinkt, nicht kopiert)
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={event.bildUrl}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setKaputt(true)}
      className={`${className} object-cover transition-transform duration-500 group-hover:scale-[1.03]`}
    />
  );
}

function Kalenderblatt({ iso, klein }: { iso: string; klein?: boolean }) {
  const blatt = kalenderblatt(iso);
  return (
    <div className={`rounded-2xl bg-flaeche/95 text-center leading-none shadow ${klein ? "min-w-12 px-2 py-1" : "min-w-14 px-2.5 py-1.5"}`}>
      <div className="text-[0.7rem] font-bold tracking-wide text-gedaempft">{blatt.wochentag}</div>
      <div className={`font-titel text-foreground ${klein ? "text-xl" : "text-2xl"}`}>{blatt.tag}</div>
      <div className="text-[0.7rem] font-semibold text-gedaempft">{blatt.monat}</div>
    </div>
  );
}

/** Kalenderblatt für Veranstaltungen, die schon länger laufen: oben grün „LÄUFT“, darunter das Ende („bis 31. Dez“). */
function LaeuftBlatt({ ende, klein }: { ende: string; klein?: boolean }) {
  const blatt = kalenderblatt(ende);
  return (
    <div
      aria-label={`läuft bis ${blatt.tag}. ${blatt.monat}`}
      className={`overflow-hidden rounded-2xl bg-flaeche/95 text-center leading-none shadow ${klein ? "min-w-12" : "min-w-14"}`}
    >
      <div className="bg-laerche px-1.5 py-[3px] text-[0.62rem] font-bold tracking-wide text-flaeche">LÄUFT</div>
      <div className={klein ? "px-2 pb-1 pt-0.5" : "px-2.5 pb-1.5 pt-1"}>
        <div className="text-[0.68rem] font-semibold text-gedaempft">bis</div>
        <div className={`font-titel text-foreground ${klein ? "text-lg" : "text-2xl"}`}>{blatt.tag}</div>
        <div className="text-[0.68rem] font-semibold text-gedaempft">{blatt.monat}</div>
      </div>
    </div>
  );
}

/** „Läuft seit 5. Nov · noch 18 Tage“ – grün hinterlegt, damit man auf einen Blick sieht: das ist kein vergangener Termin. */
function LaeuftHinweis({ text, klein }: { text: string; klein?: boolean }) {
  return (
    <p
      data-tour="laeuft-hinweis"
      className={`mt-1 flex w-fit max-w-full items-start gap-1.5 rounded-lg bg-laerche/15 px-2 py-0.5 font-semibold leading-snug text-laerche ${
        klein ? "text-[0.82rem]" : "text-[0.9rem]"
      }`}
    >
      <CalendarClock aria-hidden className={`shrink-0 ${klein ? "mt-px h-3.5 w-3.5" : "mt-0.5 h-4 w-4"}`} />
      <span className="min-w-0">{text}</span>
    </p>
  );
}

function Warnung({ event }: { event: EventKurz }) {
  const abgesagt = event.status === "abgesagt";
  const geaendert = event.status === "geaendert";
  if (!(event.sicherheit === "unsicher" || geaendert || abgesagt)) return null;
  return (
    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-abendsonne-zart px-3 py-1 text-[0.85rem] font-semibold text-abendsonne">
      <TriangleAlert aria-hidden className="h-4 w-4" />
      {abgesagt ? "Abgesagt?" : geaendert ? "Termin geändert" : "Datum bitte prüfen"}
    </p>
  );
}

const km = (e: EventKurz) => (e.entfernungKm != null ? `${Math.round(e.entfernungKm)} km` : null);

/** „+2 weitere Termine“ – erst beim Antippen klappen die anderen Tage auf (jeder führt zu seiner eigenen Seite). */
function WeitereTermine({ liste, schmal }: { liste: EventKurz[]; schmal?: boolean }) {
  const [offen, setOffen] = useState(false);
  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={() => setOffen((o) => !o)}
        aria-expanded={offen}
        aria-label={liste.length === 1 ? "1 weiteren Termin anzeigen" : `${liste.length} weitere Termine anzeigen`}
        className={`flex min-h-11 w-full items-center gap-2 rounded-2xl bg-abendsonne-zart text-left text-[0.9rem] font-semibold text-abendsonne ${schmal ? "px-2.5" : "px-3"}`}
      >
        <CalendarDays aria-hidden className="h-5 w-5 shrink-0" />
        <span className="min-w-0 flex-1 whitespace-nowrap">
          {schmal
            ? `+${liste.length} ${liste.length === 1 ? "Termin" : "Termine"}`
            : liste.length === 1
              ? "+1 weiterer Termin"
              : `+${liste.length} weitere Termine`}
        </span>
        <ChevronDown aria-hidden className={`h-5 w-5 shrink-0 transition-transform ${offen ? "rotate-180" : ""}`} />
      </button>
      {offen && (
        <ul className="mt-1 flex flex-col gap-1">
          {liste.map((e) => (
            <li key={e.id}>
              <Link
                href={`/event/${e.id}`}
                className={`flex min-h-11 items-center gap-2 rounded-xl bg-flaeche text-[0.9rem] ring-1 ring-linie hover:bg-see-zart ${schmal ? "px-2.5" : "px-3"}`}
              >
                {schmal ? (
                  // Kachel ist schmal: nur „Mi 9. Dez“
                  <span className="font-semibold">
                    {kalenderblatt(e.beginn).wochentag.slice(0, 1)}
                    {kalenderblatt(e.beginn).wochentag.slice(1).toLowerCase()} {kalenderblatt(e.beginn).tag}. {kalenderblatt(e.beginn).monat}
                  </span>
                ) : (
                  <>
                    <span className="font-semibold">{tagText(e.beginn)}</span>
                    <span className="truncate text-gedaempft">{zeitText(e)}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EventKarte({
  event,
  index = 0,
  zeigeTag = true,
  ansicht = "gross",
  mitBild = false,
  weitere,
  ab,
}: {
  event: EventKurz;
  index?: number;
  zeigeTag?: boolean;
  ansicht?: Ansicht;
  /** Liste mit kleinem Bild statt Kalenderblatt (Datum steht dann in der Zeile) */
  mitBild?: boolean;
  /** Weitere Termine derselben Veranstaltung → orangener Rand und „+N weitere Termine“ */
  weitere?: EventKurz[];
  /**
   * Erster Tag der Suche (YYYY-MM-DD). Was schon vorher begonnen hat (Führung „seit 1. Jänner“), zeigt dann diesen Tag
   * im Kalenderblatt und „läuft bis …“ – sonst stünde bei einer Suche im Mai „Do 1. Jän“ da.
   */
  ab?: string;
}) {
  const mehrere = !!weitere?.length;
  const hauptKat = event.kategorien[0] ?? "sonstiges";
  const kat = kategorieInfo(hauptKat);
  // Schon vor dem ersten Tag begonnen und an diesem Tag noch im Gang (was davor schon zu Ende war, zeigt sein eigenes Datum)
  const vorher = !!ab && !!event.ende && wienTag(new Date(event.beginn)) < ab && wienTag(new Date(event.ende)) >= ab;
  const laeuft = ab ? vorher : laeuftGerade(event);
  const blattIso = vorher ? `${ab}T12:00:00Z` : event.beginn;
  // „läuft bis 31. Dez“ sagt mehr als „läuft gerade“ – und passt auch, wenn der gesuchte Tag in der Zukunft liegt
  const laeuftText = laeuft && event.ende ? laeuftBisText({ ...event, ende: event.ende }, ab) : "läuft gerade";
  // Läuft schon länger (ab 4 Tagen) → grüner Rand, Kalenderblatt „LÄUFT bis …“ und „Läuft seit … · noch … Tage“
  const lang = laeuft ? laengerLaufend(event, ab) : null;
  const blatt = (klein?: boolean) => (lang ? <LaeuftBlatt ende={lang.ende} klein={klein} /> : <Kalenderblatt iso={blattIso} klein={klein} />);
  const abgesagt = event.status === "abgesagt";
  const wann = `${zeigeTag && !laeuft ? `${tagText(event.beginn)} · ` : ""}${zeitText(event)}`;
  const titelKlasse = `font-titel text-foreground hyphens-auto [overflow-wrap:anywhere] ${abgesagt ? "line-through opacity-60" : ""}`;
  const land = event.land !== "AT" ? <span aria-label={LAENDER[event.land].name}>{LAENDER[event.land].flagge} </span> : null;

  const huelle = (inhalt: React.ReactNode, herz: React.ReactNode, linkKlasse: string) => (
    <motion.li
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index, 8) * 0.04, ease: "easeOut" }}
      className="relative min-w-0 list-none"
    >
      {/* Kacheln gleich hoch halten – außer wenn darunter noch „weitere Termine“ kommt */}
      <div className={`relative ${linkKlasse.includes("h-full") && !mehrere ? "h-full" : ""}`}>
        <Link
          href={`/event/${event.id}`}
          data-laeuft={lang ? "" : undefined}
          className={`group block overflow-hidden bg-flaeche shadow-karte transition-transform active:scale-[0.99] ${
            mehrere ? "ring-2 ring-abendsonne" : lang ? "ring-2 ring-laerche" : "ring-1 ring-linie"
          } ${linkKlasse}`}
        >
          {inhalt}
        </Link>
        {herz}
      </div>
      {mehrere && <WeitereTermine liste={weitere!} schmal={ansicht === "kacheln"} />}
    </motion.li>
  );

  // ── Liste: kompakt, viele auf einen Blick ──
  if (ansicht === "liste") {
    return huelle(
      <div className={`flex items-center gap-3 pl-3 pr-14 ${mitBild ? "py-2.5" : "py-3"}`}>
        {mitBild ? (
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl">
            <Bild event={event} kat={hauptKat} className="h-full w-full" />
          </div>
        ) : zeigeTag ? (
          blatt(true)
        ) : (
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl">
            <KategorieBild kategorie={hauptKat} className="h-full w-full" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3 className={`${titelKlasse} line-clamp-2 leading-snug ${mitBild ? "text-[1.02rem]" : "text-[1.1rem]"}`}>{event.titel}</h3>
          {lang ? (
            <LaeuftHinweis text={lang.text} klein />
          ) : (
            <p className="mt-0.5 truncate text-[0.9rem] text-gedaempft">
              {laeuft && event.ende ? (
                <strong className="text-laerche">{laeuftText}</strong>
              ) : mitBild ? (
                wann
              ) : (
                zeitText(event)
              )}
            </p>
          )}
          {/* Entfernung zuerst, der Ort fließt dahinter (zwei Zeilen) – so wird der Ortsname nicht neben der km-Zahl zerstückelt */}
          <p className="line-clamp-2 min-w-0 break-words text-[0.9rem] leading-snug text-gedaempft">
            {km(event) && <strong className="font-semibold text-foreground">{km(event)} · </strong>}
            {land}
            {event.ortName}
          </p>
          <Warnung event={event} />
        </div>
      </div>,
      <div className="absolute right-2 top-1/2 -translate-y-1/2">
        <HerzKnopf eventId={event.id} titel={event.titel} />
      </div>,
      "rounded-2xl"
    );
  }

  // ── Kacheln: zwei nebeneinander ──
  if (ansicht === "kacheln") {
    return huelle(
      <>
        <div className="relative h-24 w-full overflow-hidden">
          <Bild event={event} kat={hauptKat} className="h-full w-full" />
          {zeigeTag && (
            <div className="absolute left-2 top-2">{blatt(true)}</div>
          )}
        </div>
        <div className="px-3 pb-3 pt-2">
          <p className="truncate text-[0.75rem] font-bold uppercase tracking-wide" style={{ color: kat.farbe }}>
            {kat.name}
          </p>
          <h3 className={`${titelKlasse} mt-0.5 line-clamp-3 text-[1.05rem] leading-snug`}>{event.titel}</h3>
          {lang ? (
            <LaeuftHinweis text={lang.kurz} klein />
          ) : (
            <p className="mt-1 truncate text-[0.85rem] text-gedaempft">{laeuft ? laeuftText : zeitText(event)}</p>
          )}
          <p lang="de" className="line-clamp-2 hyphens-auto break-words text-[0.85rem] leading-snug text-gedaempft">
            {land}
            {event.ortName}
          </p>
          {km(event) && <p className="text-[0.85rem] font-semibold">{km(event)}</p>}
          <Warnung event={event} />
        </div>
      </>,
      <div className="absolute right-1.5 top-1.5">
        <HerzKnopf eventId={event.id} titel={event.titel} />
      </div>,
      "h-full rounded-2xl"
    );
  }

  // ── Groß: Bild oben, alles gut lesbar ──
  return huelle(
    <>
      <div className="relative h-36 w-full overflow-hidden">
        <Bild event={event} kat={hauptKat} className="h-full w-full" />
        {zeigeTag && (
          <div className="absolute left-3 top-3">{blatt()}</div>
        )}
        {laeuft && !lang && (
          <span className="absolute bottom-3 left-3 rounded-full bg-laerche px-3 py-1 text-[0.85rem] font-bold text-flaeche shadow">
            {laeuftText}
          </span>
        )}
      </div>

      <div className="px-4 pb-4 pt-3">
        <p className="text-[0.85rem] font-bold uppercase tracking-wide" style={{ color: kat.farbe }}>
          {kat.name}
        </p>
        <h3 className={`${titelKlasse} mt-1 text-[1.3rem] leading-snug`}>{event.titel}</h3>

        {lang ? (
          <div className="mt-2">
            <LaeuftHinweis text={lang.text} />
          </div>
        ) : (
          <p className="mt-2 flex min-w-0 items-start gap-2 text-gedaempft">
            <Clock aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
            <span className="min-w-0">{wann}</span>
          </p>
        )}
        <p className="mt-1 flex min-w-0 items-center gap-2 text-gedaempft">
          <MapPin aria-hidden className="h-5 w-5 shrink-0" />
          <span lang="de" className="line-clamp-2 min-w-0 hyphens-auto break-words leading-snug">
            {land}
            {event.ortName}
          </span>
          {km(event) && <strong className="shrink-0 font-semibold text-foreground">· {km(event)}</strong>}
        </p>
        <Warnung event={event} />
      </div>
    </>,
    <div className="absolute right-3 top-3">
      <HerzKnopf eventId={event.id} titel={event.titel} />
    </div>,
    "rounded-3xl"
  );
}
