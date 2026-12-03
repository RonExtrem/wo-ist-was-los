"use client";

// Eine gemeinsame Suche für „Suchen“ und „Karte“ (Michi: „dass in der Karte auch dieselben Reiter ausgewählt sind“).
// Die Filter stehen in der Adresse (Zurück-Knopf, „Alle“-Links der Startseite) und werden zusätzlich gemerkt:
// Kommt man ohne Filter in der Adresse auf eine der beiden Seiten, gilt die zuletzt eingestellte Suche.
import { useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/client/app-zustand";
import { adresseErsetzen } from "@/lib/client/zurueck-taste";
import { landVonRegion } from "@/lib/regionen";

export const ZEITEN = [
  { id: "heute-morgen", text: "Heute & morgen" },
  { id: "wochenende", text: "Wochenende" },
  { id: "woche", text: "7 Tage" },
  { id: "monat", text: "30 Tage" },
  { id: "drei-monate", text: "3 Monate" },
  { id: "jahr", text: "1 Jahr" },
] as const;
export type ZeitId = (typeof ZEITEN)[number]["id"];
// „5“ = „Nur im Ort“: was in Klagenfurt, Villach … selbst los ist (Ort oben unter „Wo?“ wählen)
export const UMKREISE = ["5", "10", "25", "50", "75", "100", "150", "alle"] as const;
/** Diese Angaben in der Adresse setzt „Zurücksetzen“ zurück */
export const FILTER_PARAMETER = ["kat", "land", "region", "gratis", "radius", "zeit"];
/** Das wandert zwischen Suchen und Karte mit (dazu Suchtext und „Nur neue“) */
const GETEILT = [...FILTER_PARAMETER, "q", "neu"];
const SPEICHER = "wiwl-suche";

function gemerkt(): string {
  try {
    return sessionStorage.getItem(SPEICHER) ?? "";
  } catch {
    return "";
  }
}
function merke(wert: string) {
  try {
    sessionStorage.setItem(SPEICHER, wert);
  } catch {
    /* egal */
  }
}

/** Liste aus der aktuellen Adresse (nicht aus dem letzten Zeichnen – schnelle Tipps hintereinander) */
const ausAdresse = (feld: string) => (new URLSearchParams(window.location.search).get(feld) ?? "").split(",").filter(Boolean);

export function useSuche() {
  const { einstellungen } = useApp();
  const params = useSearchParams();

  const zeit = (ZEITEN.find((z) => z.id === params.get("zeit"))?.id ?? "monat") as ZeitId;
  const radius = (params.get("radius") ?? String(einstellungen.umkreisKm)) as string;
  const katText = params.get("kat") ?? "";
  const landText = params.get("land") ?? "";
  const regionText = params.get("region") ?? "";
  const kat = useMemo(() => katText.split(",").filter(Boolean), [katText]);
  const land = useMemo(() => landText.split(",").filter(Boolean), [landText]);
  const region = useMemo(() => regionText.split(",").filter(Boolean), [regionText]);
  const gratis = params.get("gratis") === "1";
  const q = params.get("q") ?? "";
  const neu = Number(params.get("neu")) || 0;
  const etwasGefiltert = FILTER_PARAMETER.some((p) => params.has(p));

  /** Angaben in der Adresse ändern (null/"" = entfernen) – ohne neuen Verlaufs-Eintrag */
  const setze = (aenderung: Record<string, string | null>) => {
    // Aktuelle Adresse als Basis – so gehen schnelle Tipps hintereinander nicht verloren
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(aenderung)) {
      if (v == null || v === "") p.delete(k);
      else p.set(k, v);
    }
    adresseErsetzen(`${window.location.pathname}${p.size ? `?${p}` : ""}`);
  };
  const zuruecksetzen = () => setze(Object.fromEntries(FILTER_PARAMETER.map((p) => [p, null])));

  // ── Land & Bundesland (ersetzen den Umkreis, wie bei Willhaben) ──
  // Ein Bundesland braucht sein Land in „land“ – sonst kämen die anderen Länder ungefiltert mit (siehe events-server)
  const ganzesLandUmschalten = (l: string) => {
    const laender = ausAdresse("land");
    const regionen = ausAdresse("region");
    const eigene = regionen.filter((r) => landVonRegion(r) === l);
    if (laender.includes(l) && eigene.length === 0) {
      const rest = laender.filter((x) => x !== l);
      setze({ land: rest.join(",") || null, radius: rest.length || regionen.length ? "alle" : null });
    } else {
      setze({ land: [...new Set([...laender, l])].join(","), region: regionen.filter((r) => landVonRegion(r) !== l).join(",") || null, radius: "alle" });
    }
  };
  const regionUmschalten = (id: string) => {
    const l = landVonRegion(id);
    if (!l) return;
    let laender = ausAdresse("land");
    let regionen = ausAdresse("region");
    if (regionen.includes(id)) {
      regionen = regionen.filter((x) => x !== id);
      // Letztes Bundesland dieses Landes abgewählt → Land auch weg
      if (!regionen.some((r) => landVonRegion(r) === l)) laender = laender.filter((x) => x !== l);
    } else {
      regionen = [...regionen, id];
      if (!laender.includes(l)) laender = [...laender, l];
    }
    setze({ region: regionen.join(",") || null, land: laender.join(",") || null, radius: regionen.length || laender.length ? "alle" : null });
  };

  // ── Gemeinsame Suche merken / beim Seitenwechsel wieder einsetzen ──
  const geteilt = GETEILT.filter((p) => params.has(p))
    .map((p) => `${p}=${encodeURIComponent(params.get(p) ?? "")}`)
    .join("&");
  // Läuft bei jedem Sichtbarwerden der Seite – Next hält Suchen und Karte im Hintergrund offen (Activity),
  // beim Zurückkommen laufen die Effekte neu, die Seite selbst wird aber nicht neu aufgebaut.
  const geradeEingesetzt = useRef(false);
  useEffect(() => {
    const jetzt = new URLSearchParams(window.location.search);
    const alt = gemerkt();
    if (alt && !GETEILT.some((k) => jetzt.has(k))) {
      for (const [k, v] of new URLSearchParams(alt)) jetzt.set(k, v);
      geradeEingesetzt.current = true;
      adresseErsetzen(`${window.location.pathname}?${jetzt}`);
    }
  }, []);
  useEffect(() => {
    // Direkt nach dem Einsetzen steht hier noch die alte (leere) Adresse – nicht als neue Suche merken
    if (geradeEingesetzt.current) {
      geradeEingesetzt.current = false;
      return;
    }
    merke(geteilt);
  }, [geteilt]);

  return { zeit, radius, kat, land, region, gratis, q, neu, etwasGefiltert, setze, zuruecksetzen, ganzesLandUmschalten, regionUmschalten };
}

export type Suche = ReturnType<typeof useSuche>;
