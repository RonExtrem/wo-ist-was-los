"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp } from "lucide-react";

/** Kleiner Pfeil nach längerem Scrollen – ein Tipp und man ist wieder oben. (Auf „Suchen“ läuft „Deine Auswahl“ oben mit, dort ändert man die Filter.) */
export function NachObenKnopf() {
  const pfad = usePathname();
  const [sichtbar, setSichtbar] = useState(false);

  useEffect(() => {
    const pruefen = () => setSichtbar(window.scrollY > 900);
    pruefen();
    window.addEventListener("scroll", pruefen, { passive: true });
    return () => window.removeEventListener("scroll", pruefen);
  }, [pfad]);

  return (
    <AnimatePresence>
      {sichtbar && (
        <motion.button
          key="nach-oben"
          type="button"
          initial={{ opacity: 0, y: 16, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.9 }}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Nach oben"
          className="fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-see text-white shadow-karte ring-2 ring-white/70"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.25rem)" }}
        >
          <ArrowUp aria-hidden className="h-6 w-6" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
