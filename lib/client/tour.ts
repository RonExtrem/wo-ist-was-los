"use client";

// Geführte Tour durch die App: Fortschritt im Handy speichern, damit sie auch nach einem Neuladen weiterläuft.
// Es gibt die große Tour („app“) und kleine Touren zu einzelnen Neuigkeiten (ID aus components/neuigkeiten.tsx).
const SCHLUESSEL = "wiwl-tour";
const ART = "wiwl-tour-art";
const EREIGNIS = "wiwl-tour";

/** Aktueller Schritt (0 = erster) oder null, wenn keine Tour läuft. */
export function tourSchritt(): number | null {
  try {
    const v = localStorage.getItem(SCHLUESSEL);
    return v == null ? null : Number(v) || 0;
  } catch {
    return null;
  }
}

/** Welche Tour läuft: „app“ (alles) oder die ID einer Neuigkeit */
export function tourArt(): string {
  try {
    return localStorage.getItem(ART) ?? "app";
  } catch {
    return "app";
  }
}

/** Für useSyncExternalStore: Art und Schritt zusammen (ändert sich bei jedem Wechsel) */
export function tourStand(): string | null {
  const s = tourSchritt();
  return s == null ? null : `${tourArt()}|${s}`;
}

export function setzeTourSchritt(schritt: number | null, art?: string) {
  try {
    if (schritt == null) {
      localStorage.removeItem(SCHLUESSEL);
      localStorage.removeItem(ART);
    } else {
      if (art) localStorage.setItem(ART, art);
      localStorage.setItem(SCHLUESSEL, String(schritt));
    }
  } catch {
    /* privater Modus – Tour läuft dann nur bis zum Neuladen nicht weiter */
  }
  window.dispatchEvent(new Event(EREIGNIS));
}

export const tourStarten = () => setzeTourSchritt(0, "app");
/** Kleine Tour zu einer Neuigkeit („Zeig's mir“) */
export const neuigkeitsTourStarten = (id: string) => setzeTourSchritt(0, id);

export function tourAbo(fn: () => void) {
  window.addEventListener(EREIGNIS, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EREIGNIS, fn);
    window.removeEventListener("storage", fn);
  };
}
