"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp } from "lucide-react";

/** „Nach oben“ nach längerem Scrollen – ein Tipp und man ist wieder oben. (Auf „Suchen“ läuft „Deine Auswahl“ oben mit, dort ändert man die Filter.) */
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
        // Mittig statt rechts: rechts sitzen in jeder Karte die Herzen, die würde der Knopf sonst verdecken
        <motion.div
          key="nach-oben"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.5rem)" }}
        >
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="pointer-events-auto flex min-h-11 items-center gap-1.5 rounded-full bg-see px-4 text-[0.95rem] font-bold text-auf-see shadow-karte ring-2 ring-white/70"
          >
            <ArrowUp aria-hidden className="h-5 w-5" /> Nach oben
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
