"use client";

// Fenster von unten (eigener Dialog, keine Browser-Popups) – für Karte und Suche.
// Liegt per Portal direkt im <body>: so sitzt es immer über der unteren Leiste und wird nicht von einem
// verschobenen Elternteil (transform) eingesperrt. Solange es offen ist, scrollt die Seite dahinter nicht mit.
import { useEffect, useRef, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useZurueckSchliesst } from "@/lib/client/zurueck-taste";

const nichts = () => () => {};
/** true erst im Browser (beim Server-Rendern gibt es kein document.body) */
function useImBrowser() {
  return useSyncExternalStore(nichts, () => true, () => false);
}

export function UntenBlatt({
  offen,
  titel,
  schliessen,
  children,
  fuss,
  inhaltRef,
  ebene = "z-50",
}: {
  offen: boolean;
  titel: string;
  schliessen: () => void;
  children: ReactNode;
  /** Fester Bereich unten (z. B. „Anzeigen“-Knopf) – scrollt nicht mit */
  fuss?: ReactNode;
  /** Zugriff auf den scrollbaren Inhalt (z. B. um einen Abschnitt darin sichtbar zu machen) */
  inhaltRef?: Ref<HTMLDivElement>;
  /** Ebene (z-Index-Klasse) – höher, wenn es über einem anderen Fenster (z. B. Willkommen) aufgehen muss */
  ebene?: string;
}) {
  const imBrowser = useImBrowser();
  // Immer die aktuelle Schließen-Funktion (die Seiten übergeben sie neu bei jedem Zeichnen)
  const zu = useRef(schliessen);
  useEffect(() => {
    zu.current = schliessen;
  });

  // Zurück-Knopf am Handy schließt das Fenster
  useZurueckSchliesst(offen, () => zu.current());

  // Seite dahinter festhalten + Escape schließt
  useEffect(() => {
    if (!offen) return;
    const html = document.documentElement;
    const vorher = html.style.overflow;
    html.style.overflow = "hidden";
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") zu.current();
    };
    window.addEventListener("keydown", taste);
    return () => {
      html.style.overflow = vorher;
      window.removeEventListener("keydown", taste);
    };
  }, [offen]);

  if (!imBrowser) return null;
  return createPortal(
    <AnimatePresence>
      {offen && (
        <motion.div
          className={`fixed inset-0 ${ebene} flex items-end justify-center`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <button type="button" aria-label="Schließen" className="absolute inset-0 bg-black/45" onClick={schliessen} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={titel}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 36 }}
            className="relative flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-[2rem] bg-flaeche p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-foreground shadow-2xl"
          >
            <div className="mx-auto mb-4 h-1.5 w-12 shrink-0 rounded-full bg-linie" />
            <div className="flex shrink-0 items-center gap-2">
              <h2 className="min-w-0 flex-1 font-titel text-2xl leading-tight">{titel}</h2>
              <button
                type="button"
                onClick={schliessen}
                aria-label="Schließen"
                className="flex h-12 w-12 items-center justify-center rounded-full bg-flaeche-2"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            <div ref={inhaltRef} className="-mx-1 mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">
              {children}
            </div>
            {fuss && <div className="mt-3 shrink-0">{fuss}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
