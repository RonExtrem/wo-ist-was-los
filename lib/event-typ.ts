// Gemeinsame Typen für Events (Server ↔ Browser)

export interface EventKurz {
  id: string;
  titel: string;
  kurzbeschreibung: string | null;
  beginn: string; // ISO
  ende: string | null;
  ganztaegig: boolean;
  ortName: string;
  land: "AT" | "SI" | "IT";
  region: string | null;
  kategorien: string[];
  gratis: boolean | null;
  bildUrl: string | null;
  sicherheit: "sicher" | "unsicher";
  status: "aktiv" | "geaendert" | "abgesagt" | "verschwunden";
  lat: number | null;
  lng: number | null;
  entfernungKm: number | null;
}

export interface EventDetail extends EventKurz {
  adresse: string | null;
  preisText: string | null;
  freiluft: boolean | null;
  originalsprache: string;
  links: { url: string; quelle: string | null }[];
}

export interface EventFilter {
  lat: number;
  lng: number;
  radiusKm: number | null; // null = alle
  von: string; // ISO
  bis: string; // ISO
  kategorien?: string[];
  laender?: string[];
  /** Bundesländer/Regionen (IDs aus lib/regionen.ts) – schränken nur ihr eigenes Land ein */
  regionen?: string[];
  nurGratis?: boolean;
  suche?: string;
  /** Nur neu dazugekommene Events: seit dem letzten Nachtlauf („nacht“) oder der letzten X Tage */
  neuTage?: NeuWahl;
  /** Höchstzahl der Ergebnisse (Karte braucht mehr als die Liste) */
  max?: number;
  /** „naehe“ = nächste zuerst, sonst nach Beginn */
  sortierung?: "naehe" | "datum";
}

/** „Nur neu dazugekommene“: seit heute Nacht oder die letzten X Tage */
export type NeuWahl = "nacht" | number;

/** Wert aus der Adresse („nacht“, „3“, „7“ …) lesen – alles andere = kein Filter */
export function neuAusText(v: string | null | undefined): NeuWahl | undefined {
  if (v === "nacht") return "nacht";
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 30) : undefined;
}

export const LAENDER: Record<string, { name: string; flagge: string }> = {
  AT: { name: "Österreich", flagge: "🇦🇹" },
  SI: { name: "Slowenien", flagge: "🇸🇮" },
  IT: { name: "Italien", flagge: "🇮🇹" },
};
