"use client";

// „Neu in der App“: Nach einem Update einmal ein Fenster von unten mit dem, was neu ist – und „Zeig's mir“ für eine
// kleine Tour (Wunsch von Michi: „damit er weiß, was geändert wurde“). Die Liste steht in components/neuigkeiten.tsx.
// Wer die App gerade erst einrichtet, bekommt die große Tour und sieht die alten Neuigkeiten nicht.
// In den Einstellungen öffnet „Was ist neu?“ das Fenster jederzeit wieder (mit allen Neuigkeiten).
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { neuigkeitsTourStarten, tourSchritt } from "@/lib/client/tour";
import { wennVerlaufRuhig } from "@/lib/client/zurueck-taste";
import { UntenBlatt } from "./UntenBlatt";
import { NEUIGKEITEN, type Neuigkeit } from "./neuigkeiten";

const SCHLUESSEL = "wiwl-neuigkeiten-gesehen";
const EREIGNIS = "wiwl-neuigkeiten-zeigen";

/** Aus den Einstellungen: alle Neuigkeiten zeigen */
export const neuigkeitenZeigen = () => window.dispatchEvent(new Event(EREIGNIS));

function gesehen(): string | null {
  try {
    return localStorage.getItem(SCHLUESSEL);
  } catch {
    return null;
  }
}
function alleGesehen() {
  try {
    if (NEUIGKEITEN[0]) localStorage.setItem(SCHLUESSEL, NEUIGKEITEN[0].id);
  } catch {
    /* egal */
  }
}

export function NeuInDerApp() {
  const { bereit, einstellungen } = useApp();
  const [liste, setListe] = useState<Neuigkeit[] | null>(null);
  const [alle, setAlle] = useState(false);

  // Nach dem Start einmal prüfen: gibt es Neuigkeiten, die dieses Handy noch nicht gesehen hat?
  useEffect(() => {
    if (!bereit || !NEUIGKEITEN.length) return;
    if (!einstellungen.eingerichtet) {
      alleGesehen(); // frisch eingerichtet: die große Tour erklärt ohnehin alles
      return;
    }
    const zuletzt = gesehen();
    if (zuletzt === NEUIGKEITEN[0].id) return;
    const bis = NEUIGKEITEN.findIndex((n) => n.id === zuletzt);
    // Noch nie etwas gesehen (App von vor dieser Funktion): nur die neueste zeigen
    const neue = NEUIGKEITEN.slice(0, bis < 0 ? 1 : bis).slice(0, 3);
    // Nicht mitten in eine laufende Tour hinein – kurz warten, bis die Startseite steht
    const t = setTimeout(() => {
      if (tourSchritt() == null) setListe(neue);
    }, 1200);
    return () => clearTimeout(t);
  }, [bereit, einstellungen.eingerichtet]);

  useEffect(() => {
    const zeigen = () => {
      setAlle(true);
      setListe(NEUIGKEITEN);
    };
    window.addEventListener(EREIGNIS, zeigen);
    return () => window.removeEventListener(EREIGNIS, zeigen);
  }, []);

  const schliessen = () => {
    alleGesehen();
    setListe(null);
    setAlle(false);
  };
  // Großer Knopf unten: die Tour der neuesten Neuigkeit (sofern sie eine hat)
  const tourVon = liste?.[0]?.tour?.length ? liste[0] : undefined;
  const zeigMir = (id: string) => {
    schliessen();
    // Erst starten, wenn das Fenster ganz zu ist – sonst macht sein Schritt zurück den Seitenwechsel der Tour
    // wieder rückgängig (so hing „Zeig's mir“ abgedunkelt fest)
    wennVerlaufRuhig(() => neuigkeitsTourStarten(id));
  };

  return (
    <UntenBlatt
      offen={!!liste?.length}
      titel={alle ? "Was ist neu?" : "Neu in der App ✨"}
      schliessen={schliessen}
      fuss={
        <div className="flex flex-col gap-2">
          {tourVon && (
            <button
              type="button"
              onClick={() => zeigMir(tourVon.id)}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-see px-4 text-lg font-bold text-auf-see shadow"
            >
              <Sparkles aria-hidden className="h-5 w-5" /> Zeig&apos;s mir
            </button>
          )}
          <button type="button" onClick={schliessen} className="min-h-12 w-full rounded-2xl font-semibold text-see ring-1 ring-linie">
            {tourVon ? "Später, danke" : "Passt, danke"}
          </button>
        </div>
      }
    >
      {!alle && <p className="mb-3 text-[1rem] text-gedaempft">Die App wurde gerade aktualisiert. Das ist neu:</p>}
      <ul className="flex flex-col gap-3 pb-2">
        {liste?.map((n) => (
          <li key={n.id} className="rounded-3xl bg-flaeche-2 p-4 ring-1 ring-linie">
            <p className="text-[0.85rem] font-semibold text-gedaempft">{n.datum}</p>
            <h3 className="mt-0.5 flex items-center gap-2 font-titel text-[1.35rem] leading-tight">
              <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-abendsonne" /> {n.titel}
            </h3>
            <p className="mt-1.5 text-[1rem] leading-snug">{n.text}</p>
            {/* Ältere Neuigkeiten mit eigener Tour: eigener kleiner Knopf (der große unten gehört zur neuesten) */}
            {n.tour?.length && n !== tourVon ? (
              <button
                type="button"
                onClick={() => zeigMir(n.id)}
                className="mt-3 flex min-h-11 items-center gap-2 rounded-full bg-flaeche px-4 font-semibold text-see ring-1 ring-linie"
              >
                <Sparkles aria-hidden className="h-4 w-4" /> Zeig&apos;s mir
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </UntenBlatt>
  );
}
