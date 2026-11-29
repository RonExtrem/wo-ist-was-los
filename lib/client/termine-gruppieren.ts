import type { EventKurz } from "@/lib/event-typ";

/** Gleiche Veranstaltung = gleicher Titel am gleichen Ort (Groß/Klein, Leerzeichen und Satzzeichen egal). */
function schluessel(e: EventKurz): string {
  const sauber = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return `${sauber(e.titel)}|${sauber(e.ortName)}`;
}

/**
 * Wiederkehrende Termine (z. B. „Stadtmarkt Radenthein“ jeden Freitag) zusammenfassen:
 * Liste behält nur den ersten (= in der Liste vordersten) Termin, die anderen kommen in `weitere` (nach Datum).
 */
export function termineZusammenfassen(events: EventKurz[]): { liste: EventKurz[]; weitere: Map<string, EventKurz[]> } {
  const gruppen = new Map<string, EventKurz[]>();
  for (const e of events) {
    const k = schluessel(e);
    gruppen.set(k, [...(gruppen.get(k) ?? []), e]);
  }
  const liste: EventKurz[] = [];
  const weitere = new Map<string, EventKurz[]>();
  for (const e of events) {
    const g = gruppen.get(schluessel(e))!;
    if (g[0] !== e) continue;
    liste.push(e);
    if (g.length > 1) weitere.set(e.id, g.slice(1).sort((a, b) => a.beginn.localeCompare(b.beginn)));
  }
  return { liste, weitere };
}

/**
 * Wie termineZusammenfassen, aber die Liste behält ihre Reihenfolge (z. B. nach Entfernung oder „Für dich“) –
 * gezeigt wird jeweils der früheste Termin an der Stelle, an der er in der Liste steht.
 */
export function termineZusammenfassenInReihenfolge(events: EventKurz[]): { liste: EventKurz[]; weitere: Map<string, EventKurz[]> } {
  const { liste, weitere } = termineZusammenfassen([...events].sort((a, b) => a.beginn.localeCompare(b.beginn)));
  const behalten = new Set(liste.map((e) => e.id));
  return { liste: events.filter((e) => behalten.has(e.id)), weitere };
}
