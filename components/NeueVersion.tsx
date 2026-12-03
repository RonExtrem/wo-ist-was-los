"use client";

// „Es gibt eine neue Version“: Nach einer Veröffentlichung läuft am Handy noch die alte App weiter (sie bleibt im
// Hintergrund offen). Beim Öffnen/Zurückholen fragen wir den Server nach seiner Version – ist sie neuer, kommt oben
// ein Streifen mit „Jetzt aktualisieren“ (lädt die App neu, man muss sie nicht ganz schließen).
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { RefreshCw, X } from "lucide-react";

const EIGENE = process.env.APP_VERSION ?? "entwicklung";
/** Nicht öfter als alle 5 Minuten fragen */
const ABSTAND_MS = 5 * 60_000;

export function NeueVersion() {
  const [neu, setNeu] = useState(false);
  const [spaeter, setSpaeter] = useState(false);
  const [laedt, setLaedt] = useState(false);

  useEffect(() => {
    if (EIGENE === "entwicklung") return; // am PC beim Bauen nicht
    let zuletzt = 0;
    const pruefen = () => {
      if (document.visibilityState !== "visible" || Date.now() - zuletzt < ABSTAND_MS) return;
      zuletzt = Date.now();
      fetch(`/api/version?t=${Date.now()}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { version?: string } | null) => {
          if (d?.version && d.version !== "entwicklung" && d.version !== EIGENE) setNeu(true);
        })
        .catch(() => {});
    };
    pruefen();
    document.addEventListener("visibilitychange", pruefen);
    window.addEventListener("focus", pruefen);
    const takt = setInterval(pruefen, ABSTAND_MS);
    return () => {
      document.removeEventListener("visibilitychange", pruefen);
      window.removeEventListener("focus", pruefen);
      clearInterval(takt);
    };
  }, []);

  const aktualisieren = async () => {
    setLaedt(true);
    // Service Worker auch gleich auf den neuen Stand bringen, dann neu laden
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch {
      /* egal */
    }
    window.location.reload();
  };

  return (
    <AnimatePresence>
      {neu && !spaeter && (
        <motion.div
          initial={{ y: -80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -80, opacity: 0 }}
          role="status"
          className="fixed inset-x-0 top-0 z-[70] px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)]"
        >
          {/* Zwei Zeilen: Text + X oben, großer Knopf darunter (nebeneinander wurde der Text Wort für Wort umgebrochen) */}
          <div className="mx-auto max-w-xl rounded-3xl bg-see p-3 pl-4 text-white shadow-karte">
            <div className="flex items-center gap-3">
              <RefreshCw aria-hidden className={`h-6 w-6 shrink-0 ${laedt ? "animate-spin" : ""}`} />
              <p className="min-w-0 flex-1 text-[1.05rem] font-semibold leading-snug">Es gibt eine neue Version der App.</p>
              <button
                type="button"
                onClick={() => setSpaeter(true)}
                aria-label="Später"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={aktualisieren}
              disabled={laedt}
              className="mt-2 min-h-12 w-full rounded-full bg-white px-4 text-[1.05rem] font-bold text-see"
            >
              {laedt ? "Wird aktualisiert …" : "Jetzt aktualisieren"}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
