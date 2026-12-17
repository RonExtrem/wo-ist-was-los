"use client";

// Zurück-Knopf am Handy schließt ein offenes Fenster (statt die Seite dahinter zu bewegen).
// Beim Öffnen wird ein eigener Eintrag in den Verlauf gelegt (gleiche Adresse). „Zurück“ nimmt ihn wieder weg →
// das Fenster bekommt Bescheid. Wird das Fenster anders geschlossen (X, Knopf), räumen wir den Eintrag selbst weg.
//
// Fallstrick: Ändert man im offenen Fenster die Suche (steht in der Adresse), läge darunter noch die alte Adresse –
// nach dem Schließen wäre die Änderung weg. Darum merken wir uns die neueste Adresse und schreiben sie danach zurück.
import { useEffect, useRef } from "react";

/** Marken von Fenstern, die gerade offen sind */
const offeneMarken = new Set<string>();
/** Neueste Adresse, solange ein Fenster offen ist */
let neuesteAdresse: string | null = null;
/** Läuft gerade ein Schritt zurück, den wir selbst ausgelöst haben (Fenster per X geschlossen)? */
let eigenerSchritt = 0;

/**
 * fn erst ausführen, wenn kein selbst ausgelöster Schritt zurück mehr unterwegs ist – z. B. „Fenster zu, dann Tour starten“
 * oder „Frage zu, dann Hilfe auf“. Sonst nimmt der Schritt zurück des alten Fensters den Seitenwechsel bzw. den
 * Verlaufs-Eintrag des neuen Fensters wieder weg.
 */
export function wennVerlaufRuhig(fn: () => void) {
  // Kurz warten: Ein gerade geschlossenes Fenster löst seinen Schritt zurück erst beim nächsten Zeichnen aus
  setTimeout(() => {
    if (eigenerSchritt === 0) return fn();
    let erledigt = false;
    const los = () => {
      if (erledigt) return;
      erledigt = true;
      window.removeEventListener("popstate", los);
      setTimeout(fn, 30);
    };
    window.addEventListener("popstate", los);
    setTimeout(los, 800); // zur Sicherheit, falls der Schritt nie ankommt
  }, 50);
}

/** Adresse ersetzen (z. B. Filter) – ohne neuen Verlaufs-Eintrag und ohne die Fenster-Marke zu verlieren */
export function adresseErsetzen(url: string) {
  const marke = window.history.state?.wiwlFenster as string | undefined;
  window.history.replaceState(marke ? { wiwlFenster: marke } : {}, "", url);
  if (offeneMarken.size) neuesteAdresse = window.location.href;
}

/** Nach einem Schritt zurück: war die Adresse inzwischen neuer, sie auf den jetzigen Eintrag übertragen */
function neuesteAdresseUebernehmen() {
  if (!neuesteAdresse) return;
  if (window.location.href !== neuesteAdresse) {
    const marke = window.history.state?.wiwlFenster as string | undefined;
    window.history.replaceState(marke ? { wiwlFenster: marke } : {}, "", neuesteAdresse);
  }
  if (!offeneMarken.size) neuesteAdresse = null;
}

/**
 * @param offen       ist das Fenster gerade offen?
 * @param beimZurueck wird beim Zurück-Knopf aufgerufen. Bleibt das Fenster danach offen
 *                    (z. B. weil erst nachgefragt wird), wird der Verlaufs-Eintrag neu gesetzt.
 */
export function useZurueckSchliesst(offen: boolean, beimZurueck: () => void) {
  const rueckruf = useRef(beimZurueck);
  const nochOffen = useRef(offen);
  useEffect(() => {
    rueckruf.current = beimZurueck;
    nochOffen.current = offen;
  });

  useEffect(() => {
    if (!offen) return;
    const marke = Math.random().toString(36).slice(2);
    offeneMarken.add(marke);
    neuesteAdresse = window.location.href;
    window.history.pushState({ wiwlFenster: marke }, "");
    let eintragWeg = false;

    const zurueck = () => {
      // Selbst ausgelöst (ein anderes Fenster wurde per X geschlossen) oder wir sind noch obenauf → nicht für uns
      if (eigenerSchritt > 0 || window.history.state?.wiwlFenster === marke) return;
      eintragWeg = true;
      rueckruf.current();
      setTimeout(() => {
        // Fenster fragt erst nach und bleibt offen → nächster Zurück-Druck soll wieder hier landen
        if (nochOffen.current && offeneMarken.has(marke)) {
          window.history.pushState({ wiwlFenster: marke }, "");
          eintragWeg = false;
        } else {
          neuesteAdresseUebernehmen();
        }
      }, 0);
    };
    window.addEventListener("popstate", zurueck);
    return () => {
      offeneMarken.delete(marke);
      window.removeEventListener("popstate", zurueck);
      // Per X / Knopf geschlossen → unseren Eintrag wieder wegnehmen, damit „Zurück“ danach normal funktioniert
      if (!eintragWeg && window.history.state?.wiwlFenster === marke) {
        eigenerSchritt++;
        window.addEventListener(
          "popstate",
          () =>
            setTimeout(() => {
              eigenerSchritt = Math.max(0, eigenerSchritt - 1);
              neuesteAdresseUebernehmen();
            }, 0),
          { once: true }
        );
        window.history.back();
      }
      // Per Zurück-Knopf geschlossen: die Adresse übernimmt der setTimeout in „zurueck“
    };
  }, [offen]);
}
