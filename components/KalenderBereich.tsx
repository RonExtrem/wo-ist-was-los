"use client";

// Kalender zum Antippen wie bei Booking (Michi: „Anreisetag und Abreisetag … oder eben nur ein Tag“):
// erster Tipp = erster Tag (gilt schon als einzelner Tag), zweiter Tipp = letzter Tag. Danach beginnt ein neuer Zeitraum.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const monatFmt = new Intl.DateTimeFormat("de-AT", { month: "long", year: "numeric", timeZone: "UTC" });
const langFmt = new Intl.DateTimeFormat("de-AT", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-12-26" ↔ Date (immer 12:00 UTC – keine Zeitzonen-Sprünge) */
const alsDatum = (t: string) => new Date(`${t}T12:00:00Z`);
const alsTag = (d: Date) => d.toISOString().slice(0, 10);

export function tageZwischen(von: string, bis: string): number {
  return Math.round((alsDatum(bis).getTime() - alsDatum(von).getTime()) / 86_400_000);
}

export function KalenderBereich({
  von,
  bis,
  min,
  max,
  aendern,
}: {
  von: string;
  /** letzter Tag (leer = nur ein Tag) */
  bis: string;
  min: string;
  max: string;
  aendern: (von: string, bis: string | null) => void;
}) {
  // Angezeigter Monat (erster Tag des Monats)
  const [monat, setMonat] = useState(() => `${(von || min).slice(0, 7)}-01`);
  // Nach dem ersten Tipp wartet der Kalender auf den letzten Tag
  const [wartetAufEnde, setWartetAufEnde] = useState(false);

  const erster = alsDatum(monat);
  const versatz = (erster.getUTCDay() + 6) % 7; // Montag = 0
  const tageImMonat = new Date(Date.UTC(erster.getUTCFullYear(), erster.getUTCMonth() + 1, 0)).getUTCDate();
  const zellen: (string | null)[] = [
    ...Array.from({ length: versatz }, () => null),
    ...Array.from({ length: tageImMonat }, (_, i) => alsTag(new Date(Date.UTC(erster.getUTCFullYear(), erster.getUTCMonth(), i + 1, 12)))),
  ];
  const monatWechseln = (n: number) => {
    const d = new Date(Date.UTC(erster.getUTCFullYear(), erster.getUTCMonth() + n, 1, 12));
    setMonat(alsTag(d));
  };
  const kannZurueck = monat > `${min.slice(0, 7)}-01`;
  const kannVor = monat < `${max.slice(0, 7)}-01`;
  const ende = bis && bis > von ? bis : von;

  const tippen = (tag: string) => {
    if (wartetAufEnde && von && tag >= von) {
      aendern(von, tag > von ? tag : null);
      setWartetAufEnde(false);
    } else {
      aendern(tag, null);
      setWartetAufEnde(true);
    }
  };

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => monatWechseln(-1)}
          disabled={!kannZurueck}
          aria-label="Voriger Monat"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-flaeche ring-1 ring-linie disabled:opacity-30"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <p className="flex-1 text-center font-titel text-xl capitalize" aria-live="polite">
          {monatFmt.format(erster)}
        </p>
        <button
          type="button"
          onClick={() => monatWechseln(1)}
          disabled={!kannVor}
          aria-label="Nächster Monat"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-flaeche ring-1 ring-linie disabled:opacity-30"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[0.8rem] font-bold text-gedaempft" aria-hidden>
        {WOCHENTAGE.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>
      <div role="group" aria-label="Tage zum Antippen" className="grid grid-cols-7 gap-y-1">
        {zellen.map((tag, i) => {
          if (!tag) return <span key={`leer-${i}`} />;
          const aus = tag < min || tag > max;
          const istVon = tag === von;
          const istBis = tag === ende && ende !== von;
          const drin = von && tag > von && tag < ende;
          const rand = istVon || istBis;
          const wochenende = (i % 7) >= 5;
          return (
            <div
              key={tag}
              className={`relative flex h-11 items-center justify-center ${
                // Band zwischen erstem und letztem Tag
                drin ? "bg-see-zart" : istVon && ende !== von ? "bg-[linear-gradient(90deg,transparent_50%,var(--see-zart)_50%)]" : istBis ? "bg-[linear-gradient(90deg,var(--see-zart)_50%,transparent_50%)]" : ""
              }`}
            >
              <button
                type="button"
                disabled={aus}
                onClick={() => tippen(tag)}
                aria-pressed={rand || !!drin}
                aria-label={langFmt.format(alsDatum(tag))}
                className={`h-11 w-11 rounded-full text-[1.05rem] tabular-nums transition-colors disabled:opacity-25 ${
                  rand ? "bg-see font-bold text-auf-see shadow" : drin ? "font-semibold text-see" : wochenende ? "font-semibold text-abendsonne" : "font-semibold"
                } ${!rand && !aus ? "hover:bg-see-zart" : ""}`}
              >
                {Number(tag.slice(8))}
              </button>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-center text-[0.9rem] text-gedaempft">
        {wartetAufEnde ? "Jetzt den letzten Tag antippen – oder so lassen für nur diesen Tag." : "Tipp den ersten Tag an, dann den letzten."}
      </p>
    </div>
  );
}
