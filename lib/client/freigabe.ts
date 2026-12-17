"use client";

// Benachrichtigungen erlauben – auch wenn das Handy sie gesperrt hat.
// Eine Web-App darf die Handy-Einstellungen nicht selbst öffnen (Chrome blockiert solche Sprünge, am Testhandy geprüft).
// Darum: eine Schritt-für-Schritt-Hilfe (components/FreigabeHilfe.tsx). Kommt man aus den Einstellungen zurück,
// schaltet die App die Benachrichtigungen selbst fertig ein.
import { pushEinschalten, pushMoeglich, pushStatus, type PushStatus } from "./push";

type Api = (pfad: string, init?: RequestInit) => Promise<Response>;

const HILFE = "wiwl-freigabe-hilfe";
/** Benachrichtigungen haben sich geändert (an/aus) – Anzeigen sollen neu nachsehen */
export const PUSH_GEAENDERT = "wiwl-push-geaendert";

export type HilfeGrund = "einstellungen" | "erinnerung";

/** Hilfe-Fenster „So erlaubst du Benachrichtigungen“ öffnen */
export const freigabeHilfeZeigen = (grund: HilfeGrund = "einstellungen") =>
  window.dispatchEvent(new CustomEvent<HilfeGrund>(HILFE, { detail: grund }));

export function freigabeHilfeAbo(fn: (grund: HilfeGrund) => void) {
  const h = (e: Event) => fn((e as CustomEvent<HilfeGrund>).detail ?? "einstellungen");
  window.addEventListener(HILFE, h);
  return () => window.removeEventListener(HILFE, h);
}

export const pushGeaendert = () => window.dispatchEvent(new Event(PUSH_GEAENDERT));

/**
 * Benachrichtigungen sicherstellen (aus einem Tipp heraus aufrufen – das Handy fragt nur nach einem Tipp):
 * schon an → fertig; noch nie gefragt → das Handy fragt; gesperrt → Hilfe-Fenster öffnet sich.
 */
export async function pushSicherstellen(api: Api, grund: HilfeGrund): Promise<PushStatus> {
  if (!pushMoeglich()) return "nicht-moeglich";
  const vorher = await pushStatus().catch(() => "aus" as const);
  if (vorher === "an") return "an";
  const s = vorher === "blockiert" ? "blockiert" : await pushEinschalten(api).catch(() => "aus" as const);
  if (s === "blockiert") freigabeHilfeZeigen(grund);
  if (s === "an") pushGeaendert();
  return s;
}

/** Welches Android? (Chrome verrät die echte Version nur auf Nachfrage – im normalen Kennungstext steht immer „10“) */
export async function androidVersion(): Promise<number | null> {
  const uad = (navigator as Navigator & {
    userAgentData?: { platform?: string; getHighEntropyValues?: (h: string[]) => Promise<{ platformVersion?: string }> };
  }).userAgentData;
  if (uad?.platform === "Android" && uad.getHighEntropyValues) {
    const v = await uad.getHighEntropyValues(["platformVersion"]).catch(() => null);
    const n = parseInt(v?.platformVersion ?? "", 10);
    if (n) return n;
  }
  const m = navigator.userAgent.match(/Android (\d+)/);
  return m ? Number(m[1]) : null;
}
