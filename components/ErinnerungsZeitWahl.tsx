"use client";

// Auswahl, wann an eine gemerkte Veranstaltung erinnert wird – mehrere Zeitpunkte gleichzeitig möglich.
import { Check } from "lucide-react";
import { ERINNERUNGS_TAGE, STANDARD_TAGE, istStandard } from "@/lib/erinnerung-zeiten";

export function ErinnerungsZeitWahl({ gewaehlt, aendern }: { gewaehlt: number[]; aendern: (neu: number[]) => void }) {
  const an = (t: number) => gewaehlt.includes(t);
  const umschalten = (t: number) => aendern(an(t) ? gewaehlt.filter((x) => x !== t) : [...gewaehlt, t].sort((a, b) => b - a));

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {ERINNERUNGS_TAGE.map((o) => {
          const aktiv = an(o.tage);
          return (
            <button
              key={o.tage}
              type="button"
              role="checkbox"
              aria-checked={aktiv}
              onClick={() => umschalten(o.tage)}
              className={`flex min-h-14 items-center gap-2 rounded-2xl px-3 text-left ring-1 transition-colors ${
                aktiv ? "bg-see text-auf-see ring-see" : "bg-flaeche-2 ring-linie"
              }`}
            >
              <span
                aria-hidden
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${aktiv ? "border-auf-see bg-auf-see text-see" : "border-linie"}`}
              >
                {aktiv && <Check className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight">{o.text}</span>
                <span className={`block text-[0.8rem] ${aktiv ? "text-auf-see/85" : "text-gedaempft"}`}>
                  {"zeit" in o ? o.zeit : "ca. 18 Uhr"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.9rem]">
        <span className="text-gedaempft">Mehrere gehen auch.</span>
        {!istStandard(gewaehlt) && (
          <button type="button" onClick={() => aendern(STANDARD_TAGE)} className="min-h-11 rounded-full px-2 font-semibold text-see">
            Wie immer (Vortag + am Tag)
          </button>
        )}
      </div>
    </div>
  );
}
