"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, ChevronDown, Heart, HeartOff, X } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { pushEinschalten, pushMoeglich, pushStatus } from "@/lib/client/push";
import { STANDARD_TAGE, tageText } from "@/lib/erinnerung-zeiten";
import { ErinnerungsZeitWahl } from "@/components/ErinnerungsZeitWahl";
import { useZurueckSchliesst } from "@/lib/client/zurueck-taste";

/** Nach dem Herz: „Soll ich dich erinnern?“ – Ja / Nein, nur merken. Eigener Dialog, kein Browser-Popup. */
export function ErinnerungsFrage() {
  const { frageFuer, schliesseFrage, setzeErinnerung, setzeEinstellungen, zeigeHinweis, api, merken, favoriten } = useApp();
  const [nichtMehrFragen, setNichtMehrFragen] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [blockiert, setBlockiert] = useState(false);
  // Wann erinnern? Standard: Vortag + am Tag – auf Wunsch eigene Zeitpunkte (Michi: „1 Woche vorher, 3 Tage vorher …“)
  const [tage, setTage] = useState<number[]>(STANDARD_TAGE);
  const [zeitenOffen, setZeitenOffen] = useState(false);
  // X, Tipp daneben oder Zurück-Knopf: erst nachfragen, ob das Merken widerrufen werden soll (Michi: „bewusst verlassen“)
  const [widerrufen, setWiderrufen] = useState(false);
  useZurueckSchliesst(!!frageFuer, () => setWiderrufen(true));

  const fertig = () => {
    setNichtMehrFragen(false);
    setBlockiert(false);
    setTage(STANDARD_TAGE);
    setZeitenOffen(false);
    setWiderrufen(false);
    schliesseFrage();
  };

  const ja = async () => {
    if (!frageFuer || !tage.length) return;
    setLaeuft(true);
    // Benachrichtigungen noch nicht an (Erlaubnis fehlt oder das Abo wurde ausgeschaltet)? Dann jetzt einschalten
    let pushAn = false;
    if (pushMoeglich()) {
      pushAn = (await pushStatus().catch(() => "aus" as const)) === "an";
      if (!pushAn) {
        const s = await pushEinschalten(api).catch(() => "aus" as const);
        if (s === "blockiert") {
          setLaeuft(false);
          setBlockiert(true);
          return;
        }
        pushAn = s === "an";
      }
    }
    setLaeuft(false);
    setzeErinnerung(frageFuer, true, tage);
    if (nichtMehrFragen) setzeEinstellungen({ erinnerungFragen: false, neueOhneErinnerung: false });
    zeigeHinweis(
      !pushMoeglich()
        ? "Gemerkt ♥ Auf diesem Gerät gehen leider keine Benachrichtigungen."
        : pushAn
          ? `Erinnerung ist eingestellt ✓ ${tageText(tage)}.`
          : "Gemerkt ♥ Aber die Benachrichtigungen sind noch aus – unter Einstellungen einschalten, dann kommt die Erinnerung."
    );
    fertig();
  };

  const nein = () => {
    // Nur künftige Herzen ohne Erinnerung – bereits eingestellte Erinnerungen bleiben
    if (nichtMehrFragen) setzeEinstellungen({ erinnerungFragen: false, neueOhneErinnerung: true });
    zeigeHinweis("Gemerkt ♥ ohne Erinnerung. Du findest es unter „Meine“.");
    fertig();
  };

  // „Ja, nicht merken“: Herz wieder weg (versehentlich angetippt)
  const nichtMerken = () => {
    if (frageFuer && favoriten.has(frageFuer)) merken(frageFuer);
    fertig();
  };

  return (
    <AnimatePresence>
      {frageFuer && (
        <motion.div
          key="erinnerungs-frage"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end bg-black/40"
          onClick={() => setWiderrufen(true)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="erinnerungs-frage-titel"
            initial={{ y: 60 }}
            animate={{ y: 0 }}
            exit={{ y: 60 }}
            onClick={(e) => e.stopPropagation()}
            className="mx-auto max-h-[92dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-[2rem] bg-flaeche px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-6 shadow-karte"
          >
            {widerrufen ? (
              // ── Nachfrage beim Verlassen ──
              <>
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-flaeche-2 text-abendsonne">
                  <HeartOff className="h-7 w-7" />
                </span>
                <h2 id="erinnerungs-frage-titel" className="font-titel mt-3 text-2xl">
                  Merken widerrufen?
                </h2>
                <p className="mt-2 text-gedaempft">
                  Vielleicht hast du das Herz nur aus Versehen angetippt. Soll die Veranstaltung wieder aus „Meine“ verschwinden?
                </p>
                <div className="mt-5 flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={nichtMerken}
                    className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-abendsonne text-lg font-bold text-white shadow-karte"
                  >
                    <HeartOff className="h-6 w-6" /> Ja, nicht merken
                  </button>
                  <button
                    type="button"
                    onClick={() => setWiderrufen(false)}
                    className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-flaeche-2 text-lg font-semibold ring-1 ring-linie"
                  >
                    <Heart className="h-5 w-5 text-abendsonne" fill="currentColor" /> Nein, gemerkt lassen
                  </button>
                </div>
              </>
            ) : (
            <>
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-abendsonne-zart text-abendsonne">
                <Heart className="h-7 w-7" fill="currentColor" />
              </span>
              <button
                type="button"
                onClick={() => setWiderrufen(true)}
                aria-label="Schließen"
                className="-mr-2 -mt-2 flex h-12 w-12 items-center justify-center rounded-full bg-flaeche-2"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            <h2 id="erinnerungs-frage-titel" className="font-titel mt-3 text-2xl">
              Gemerkt! Soll ich dich erinnern?
            </h2>
            <p className="mt-2 text-gedaempft">Dann kommt rechtzeitig eine kurze Nachricht aufs Handy.</p>

            {/* Wann? – zugeklappt steht der Standard da, aufgeklappt kann man selbst wählen */}
            <button
              type="button"
              aria-expanded={zeitenOffen}
              onClick={() => setZeitenOffen((o) => !o)}
              className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-see-zart px-4 text-left"
            >
              <BellRing aria-hidden className="h-5 w-5 shrink-0 text-see" />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.85rem] font-semibold text-see">Wann erinnern?</span>
                <span className="block font-semibold leading-snug">{tage.length ? tageText(tage) : "Noch nichts gewählt"}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[0.9rem] font-semibold text-see">
                {zeitenOffen ? "Fertig" : "Ändern"}
                <ChevronDown aria-hidden className={`h-5 w-5 transition-transform ${zeitenOffen ? "rotate-180" : ""}`} />
              </span>
            </button>
            {zeitenOffen && (
              <div className="mt-3">
                <ErinnerungsZeitWahl gewaehlt={tage} aendern={setTage} />
              </div>
            )}
            {blockiert && (
              <p className="mt-3 rounded-2xl bg-abendsonne-zart p-3 font-semibold text-abendsonne">
                Benachrichtigungen sind am Handy für diese App gesperrt. Erlauben kannst du sie in den Handy-Einstellungen → Apps → „Wo is wos
                los?“ → Benachrichtigungen.
              </p>
            )}
            <div className="mt-5 flex flex-col gap-3">
              <button
                type="button"
                onClick={ja}
                disabled={laeuft || !tage.length}
                className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-see text-lg font-bold text-auf-see shadow-karte disabled:opacity-60"
              >
                <BellRing className="h-6 w-6" />
                {laeuft ? "Einen Moment …" : tage.length ? "Ja, erinnere mich" : "Bitte einen Zeitpunkt wählen"}
              </button>
              <button
                type="button"
                onClick={nein}
                className="flex min-h-14 items-center justify-center rounded-2xl bg-flaeche-2 text-lg font-semibold ring-1 ring-linie"
              >
                Nein, nur merken
              </button>
              <label className="mt-1 flex min-h-12 cursor-pointer items-center justify-center gap-3 text-[0.95rem] text-gedaempft">
                <input
                  type="checkbox"
                  checked={nichtMehrFragen}
                  onChange={(e) => setNichtMehrFragen(e.target.checked)}
                  className="h-6 w-6 accent-[var(--see)]"
                />
                Nicht mehr fragen – immer so machen
              </label>
            </div>
            </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
