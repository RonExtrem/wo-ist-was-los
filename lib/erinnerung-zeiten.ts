// Wann an eine gemerkte Veranstaltung erinnert wird – in Tagen vorher (0 = am Tag selbst).
// Am Tag selbst kommt die Nachricht morgens (~8 Uhr), alle anderen abends (~18 Uhr) – so oft laufen die Benachrichtigungen.

export const ERINNERUNGS_TAGE = [
  { tage: 14, text: "2 Wochen vorher" },
  { tage: 7, text: "1 Woche vorher" },
  { tage: 3, text: "3 Tage vorher" },
  { tage: 2, text: "2 Tage vorher" },
  { tage: 1, text: "Am Vortag", zeit: "ca. 18 Uhr" },
  { tage: 0, text: "Am Tag selbst", zeit: "ca. 8 Uhr" },
] as const;

/** Standard wie bisher: am Vortag abends und am Tag in der Früh */
export const STANDARD_TAGE: number[] = [1, 0];

const ERLAUBT = new Set<number>(ERINNERUNGS_TAGE.map((o) => o.tage));

/** Nur erlaubte Werte, ohne Doppelte, größte zuerst – oder null, wenn ungültig/leer */
export function tageSaeubern(t: unknown): number[] | null {
  if (!Array.isArray(t)) return null;
  const liste = [...new Set(t.map(Number).filter((n) => ERLAUBT.has(n)))].sort((a, b) => b - a);
  return liste.length ? liste : null;
}

export const istStandard = (t: number[]) => t.length === STANDARD_TAGE.length && STANDARD_TAGE.every((x) => t.includes(x));

/** „1 Woche vorher, am Vortag und am Tag selbst“ */
export function tageText(t: number[]): string {
  const teile = [...t]
    .sort((a, b) => b - a)
    .map((n) => {
      const o = ERINNERUNGS_TAGE.find((x) => x.tage === n);
      const s = o?.text ?? `${n} Tage vorher`;
      return n <= 1 ? s.charAt(0).toLowerCase() + s.slice(1) : s;
    });
  const satz = teile.length > 1 ? `${teile.slice(0, -1).join(", ")} und ${teile[teile.length - 1]}` : (teile[0] ?? "");
  return satz.charAt(0).toUpperCase() + satz.slice(1);
}

/** Für die Nachricht: „Heute“, „Morgen“, „In 3 Tagen“, „In einer Woche“, „In 2 Wochen“ */
export function wannText(tage: number): string {
  if (tage === 0) return "Heute";
  if (tage === 1) return "Morgen";
  if (tage === 7) return "In einer Woche";
  if (tage === 14) return "In 2 Wochen";
  return `In ${tage} Tagen`;
}

/** Schlüssel in der Tabelle erinnerungen (alte Werte bleiben gültig) */
export const erinnerungsArt = (tage: number) => (tage === 0 ? "am_tag" : tage === 1 ? "vortag" : `tage_${tage}`);
