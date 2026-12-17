"use client";

// Geführte Tour: hebt echte Knöpfe hervor (Rest abgedunkelt) und erklärt sie. Bei Mitmach-Schritten tippt man selbst.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, Hand, X } from "lucide-react";
import { setzeTourSchritt, tourAbo, tourStand } from "@/lib/client/tour";
import { useApp } from "@/lib/client/app-zustand";
import { TOUR, type TourSchritt } from "./tour-schritte";
import { NEUIGKEITEN } from "./neuigkeiten";

interface Rahmen {
  top: number;
  left: number;
  width: number;
  height: number;
}

const RAND = 8; // Luft um das hervorgehobene Element
const ABSTAND = 16; // Mindestabstand des Erklärfensters zum Bildschirmrand
const LEISTE = 76; // Höhe der unteren Leiste (ungefähr)

/** Liegt das Element in etwas Festem (untere Leiste, Karte)? Dann hilft Scrollen nichts. */
function istFixiert(el: Element): boolean {
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    if (getComputedStyle(n).position === "fixed") return true;
  }
  return false;
}

export function Tour() {
  const stand = useSyncExternalStore(tourAbo, tourStand, () => null);
  const [art, nrText] = stand?.split("|") ?? ["app", ""];
  const schritt = stand == null ? null : Number(nrText) || 0;
  // Große Tour oder die kleine Tour einer Neuigkeit
  const neuigkeit = art === "app" ? null : NEUIGKEITEN.find((n) => n.id === art);
  const schritte = neuigkeit?.tour ?? TOUR;
  const laeuft = schritt != null && schritt < schritte.length;

  // Während der Tour lässt sich die Seite nicht verschieben – die Tour rückt selbst alles ins Bild
  useEffect(() => {
    if (!laeuft) return;
    const html = document.documentElement;
    const vorher = { overflow: html.style.overflow, overscroll: html.style.overscrollBehavior };
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = vorher.overflow;
      html.style.overscrollBehavior = vorher.overscroll;
    };
  }, [laeuft]);

  if (!laeuft) return null;
  return <TourSchrittAnzeige key={stand} nr={schritt} schritte={schritte} klein={!!neuigkeit} />;
}

function TourSchrittAnzeige({ nr, schritte, klein }: { nr: number; schritte: TourSchritt[]; klein: boolean }) {
  const TOUR = schritte;
  const s = TOUR[nr];
  const pfad = usePathname();
  const router = useRouter();
  const { zeigeHinweis } = useApp();
  const [rahmen, setRahmen] = useState<Rahmen | null>(null);
  const [gesucht, setGesucht] = useState(false);
  const [fenster, setFenster] = useState({ w: 0, h: 0 });
  const karte = useRef<HTMLDivElement>(null);
  const [kartenHoehe, setKartenHoehe] = useState(300);
  const richtigeSeite = pfad === s.seite;

  // Höhe des Erklärfensters kennen, damit es nie über den Rand ragt
  useEffect(() => {
    const el = karte.current;
    if (!el) return;
    // scrollHeight = volle Höhe, auch wenn das Fenster gerade niedriger gestellt ist (sonst Hin-und-her-Springen)
    const ro = new ResizeObserver(() => setKartenHoehe(el.scrollHeight));
    ro.observe(el);
    return () => ro.disconnect();
  });

  const beenden = useCallback(
    (fertig: boolean) => {
      setzeTourSchritt(null);
      zeigeHinweis(
        klein
          ? "Alles klar! Was neu ist, steht auch in den Einstellungen unter „Was ist neu?“."
          : fertig
            ? "Tour fertig 🎉 Du findest sie jederzeit in den Einstellungen."
            : "Tour beendet – starten kannst du sie jederzeit in den Einstellungen."
      );
    },
    [zeigeHinweis, klein]
  );
  const weiter = useCallback(() => {
    if (nr + 1 >= TOUR.length) beenden(true);
    else setzeTourSchritt(nr + 1);
  }, [nr, beenden, TOUR.length]);

  // Auf die richtige Seite wechseln (außer bei Mitmach-Schritten – dort wechselt man selbst)
  useEffect(() => {
    if (richtigeSeite || (s.tippen && pfad === s.tippen.weiterBei)) return;
    router.push(s.seite);
    // Sicherheitsnetz: Wurde der Wechsel verschluckt (z. B. weil gleichzeitig ein Fenster per Verlauf zuging), nochmal –
    // sonst bliebe nur der abgedunkelte Bildschirm ohne Erklärfenster
    const t = setInterval(() => router.replace(s.seite), 2500);
    return () => clearInterval(t);
  }, [richtigeSeite, s, pfad, router]);

  // Mitmach-Schritt geschafft: man ist auf der Zielseite gelandet
  useEffect(() => {
    if (s.tippen && pfad === s.tippen.weiterBei) weiter();
  }, [pfad, s.tippen, weiter]);

  // Ziel suchen, passend ins Bild rücken und nachmessen (Inhalte können nachladen)
  useEffect(() => {
    if (!richtigeSeite) return;
    let gescrollt = false;
    const start = Date.now();
    const messen = () => {
      setFenster({ w: window.innerWidth, h: window.innerHeight });
      if (!s.ziel) {
        setRahmen(null);
        setGesucht(true);
        return;
      }
      const el = document.querySelector(s.ziel);
      if (!el) {
        if (Date.now() - start > 4000) setGesucht(true); // nicht da (z. B. noch nichts geladen) → Fenster in der Mitte
        return;
      }
      if (!gescrollt) {
        gescrollt = true;
        if (!istFixiert(el)) {
          // Ziel weit nach oben, damit das Erklärfenster darunter Platz hat – sofort, ohne Ruckeln
          const r0 = el.getBoundingClientRect();
          const h = window.innerHeight;
          const passtDarunter = 80 + r0.height + 2 * RAND + 12 + 290 <= h - ABSTAND;
          // Passt es nicht: Ziel ganz nach oben, wenn darunter noch Platz fürs (dann niedrigere) Erklärfenster bleibt
          const knapp = ABSTAND + RAND + r0.height + 12 + 190 <= h - ABSTAND;
          const zielOben = passtDarunter ? 80 : knapp ? ABSTAND + RAND : Math.max(ABSTAND, (h - LEISTE - r0.height) / 2);
          window.scrollBy({ top: r0.top - zielOben, behavior: "instant" });
        }
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      // Leuchtrahmen im Bild halten (z. B. untere Leiste oder Kartenleiste ganz oben)
      const oben = Math.max(r.top - RAND, 3);
      const unten = Math.min(r.bottom + RAND, window.innerHeight - 3);
      const neu = { top: oben, left: r.left - RAND, width: r.width + 2 * RAND, height: Math.max(unten - oben, 0) };
      // Nur bei echter Änderung neu zeichnen (verhindert Zittern)
      setRahmen((alt) =>
        alt && Math.abs(alt.top - neu.top) < 1 && Math.abs(alt.left - neu.left) < 1 && Math.abs(alt.height - neu.height) < 1 && Math.abs(alt.width - neu.width) < 1
          ? alt
          : neu
      );
      setGesucht(true);
    };
    const erstes = requestAnimationFrame(messen);
    const t = setInterval(messen, 400);
    window.addEventListener("resize", messen);
    return () => {
      cancelAnimationFrame(erstes);
      clearInterval(t);
      window.removeEventListener("resize", messen);
    };
  }, [richtigeSeite, s.ziel]);

  if (!richtigeSeite || !gesucht) {
    // Während des Seitenwechsels nur abdunkeln und Tippen sperren
    return <div className="fixed inset-0 z-[80] bg-[rgba(4,18,22,0.55)]" aria-hidden />;
  }

  // Erklärfenster: unter dem Ziel, sonst darüber – und immer ganz im Bild
  let kartenStil: React.CSSProperties = { top: 0, bottom: 0 };
  let kartenMax: number | undefined;
  if (rahmen) {
    const unten = rahmen.top + rahmen.height + 12;
    const oben = rahmen.top - 12 - kartenHoehe;
    const maxTop = fenster.h - kartenHoehe - ABSTAND;
    const platzUnten = fenster.h - ABSTAND - unten;
    const platzOben = rahmen.top - 12 - ABSTAND;
    let top: number;
    if (unten <= maxTop) top = unten;
    else if (oben >= ABSTAND) top = oben;
    else if (Math.max(platzUnten, platzOben) >= 190) {
      // Passt weder ganz darunter noch darüber: auf die größere Seite, dafür niedriger (Text scrollt im Fenster) –
      // so bleibt das Gezeigte frei statt zugedeckt
      kartenMax = Math.max(platzUnten, platzOben);
      top = platzUnten >= platzOben ? unten : ABSTAND;
      kartenStil = { top };
    } else top = fenster.h - (rahmen.top + rahmen.height) > rahmen.top ? maxTop : ABSTAND; // zur Not über das Ziel, aber im Bild
    if (kartenMax === undefined) kartenStil = { top: Math.max(ABSTAND, Math.min(top, maxTop)) };
  }

  const sperre = "fixed z-[80] pointer-events-auto touch-none";
  return (
    <>
      {/* Abdunkeln mit Loch um das Ziel */}
      {rahmen ? (
        <div
          aria-hidden
          className={`tour-rahmen pointer-events-none fixed z-[80] rounded-2xl ${s.tippen ? "tour-puls" : ""}`}
          style={rahmen}
        />
      ) : (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[80] bg-[rgba(4,18,22,0.72)]" />
      )}

      {/* Tippen sperren – bei Mitmach-Schritten bleibt das Ziel frei */}
      {rahmen && s.tippen ? (
        <>
          <div className={sperre} style={{ top: 0, left: 0, right: 0, height: Math.max(rahmen.top, 0) }} />
          <div className={sperre} style={{ top: rahmen.top + rahmen.height, left: 0, right: 0, bottom: 0 }} />
          <div className={sperre} style={{ top: rahmen.top, left: 0, width: Math.max(rahmen.left, 0), height: rahmen.height }} />
          <div className={sperre} style={{ top: rahmen.top, left: rahmen.left + rahmen.width, right: 0, height: rahmen.height }} />
        </>
      ) : (
        <div className={`${sperre} inset-0`} />
      )}

      {/* Erklärfenster */}
      <div className="pointer-events-none fixed inset-x-4 z-[81] flex items-center justify-center" style={kartenStil}>
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={s.titel}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          ref={karte}
          style={kartenMax ? { maxHeight: kartenMax } : undefined}
          className="pointer-events-auto max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-flaeche px-4 pb-4 pt-3 text-foreground shadow-2xl ring-1 ring-linie"
        >
          <div className="flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-flaeche-2" aria-label={`Schritt ${nr + 1} von ${TOUR.length}`}>
              <div className="h-full rounded-full bg-see transition-all" style={{ width: `${((nr + 1) / TOUR.length) * 100}%` }} />
            </div>
            <span className="text-[0.85rem] font-semibold text-gedaempft">
              {nr + 1}/{TOUR.length}
            </span>
            <button
              type="button"
              onClick={() => beenden(false)}
              aria-label="Tour beenden"
              className="-my-2 -mr-2 flex h-11 w-11 items-center justify-center rounded-full text-gedaempft hover:bg-flaeche-2"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
          <h2 className="mt-1 font-titel text-[1.3rem] leading-tight">{s.titel}</h2>
          <p className="mt-1.5 text-[1rem] leading-snug">{s.text}</p>

          {s.tippen ? (
            <div className="mt-3">
              <p className="flex min-h-12 items-center gap-2 rounded-2xl bg-see-zart px-4 font-bold text-see">
                <Hand className="h-6 w-6 shrink-0 animate-bounce" /> {s.tippen.hinweis}
              </p>
              <button
                type="button"
                onClick={() => router.push(s.tippen!.weiterBei)}
                className="mt-1 min-h-11 text-[0.95rem] font-semibold text-gedaempft"
              >
                Weiter ohne Tippen →
              </button>
            </div>
          ) : (
            <div className="mt-3 flex gap-2">
              {nr > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    // Zurück über Mitmach-Schritte hinweg: auf den vorherigen erklärenden Schritt
                    let z = nr - 1;
                    while (z > 0 && TOUR[z].tippen) z--;
                    setzeTourSchritt(z);
                  }}
                  aria-label="Zurück"
                  className="flex min-h-12 w-14 items-center justify-center rounded-2xl bg-flaeche-2"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
              )}
              <button
                type="button"
                onClick={weiter}
                className="flex min-h-12 flex-1 items-center justify-center gap-1 rounded-2xl bg-see text-lg font-bold text-auf-see"
              >
                {nr === 0 && !klein ? "Los geht's" : nr + 1 === TOUR.length ? "Fertig" : "Weiter"}
                {nr + 1 < TOUR.length && <ChevronRight className="h-5 w-5" />}
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </>
  );
}
