"use client";

// „So erlaubst du Benachrichtigungen“: Fenster von unten, wenn das Handy sie für die App gesperrt hat.
// Michi wollte, dass sich die Handy-Einstellungen gleich öffnen – das lässt Android/Chrome bei Web-Apps nicht zu
// (am Testhandy geprüft). Darum zeigen wir die Schritte für genau dieses Handy, und sobald man zurück in die App kommt,
// schaltet sie die Benachrichtigungen selbst fertig ein (kein zweites Antippen nötig).
import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, ChevronDown, RefreshCw } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { pushEinschalten, pushMoeglich } from "@/lib/client/push";
import { androidVersion, freigabeHilfeAbo, pushGeaendert, type HilfeGrund } from "@/lib/client/freigabe";
import { wennVerlaufRuhig } from "@/lib/client/zurueck-taste";
import { UntenBlatt } from "./UntenBlatt";

/** Merkt sich, dass jemand gerade in den Handy-Einstellungen erlaubt – dann beim Zurückkommen selbst fertig einschalten */
const WARTET = "wiwl-push-wartet";
const warten = (an: boolean) => {
  try {
    if (an) localStorage.setItem(WARTET, String(Date.now()));
    else localStorage.removeItem(WARTET);
  } catch {
    /* egal */
  }
};
const wartet = () => {
  try {
    const t = Number(localStorage.getItem(WARTET));
    return !!t && Date.now() - t < 3 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
};

type Weg = "app-info" | "chrome";

function Schritte({ liste }: { liste: React.ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-2.5">
      {liste.map((s, i) => (
        <li key={i} className="flex items-start gap-3 rounded-2xl bg-flaeche-2 px-3 py-2.5 ring-1 ring-linie">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-see font-bold text-auf-see">{i + 1}</span>
          <span className="min-w-0 pt-0.5 text-[1.05rem] leading-snug">{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function FreigabeHilfe() {
  const { api, zeigeHinweis } = useApp();
  const [offen, setOffen] = useState(false);
  const [grund, setGrund] = useState<HilfeGrund>("einstellungen");
  const [weg, setWeg] = useState<Weg>("app-info");
  const [andererWeg, setAndererWeg] = useState(false);
  /** gesperrt = Schritte zeigen · fast = Sperre ist weg, noch einmal tippen · noch = nachgesehen, aber noch gesperrt */
  const [lage, setLage] = useState<"gesperrt" | "fast" | "noch">("gesperrt");
  const [laeuft, setLaeuft] = useState(false);

  const fertig = useCallback(() => {
    warten(false);
    setOffen(false);
    pushGeaendert();
    zeigeHinweis("Benachrichtigungen sind jetzt an 👍");
  }, [zeigeHinweis]);

  /** Nachsehen, ob die Sperre weg ist – und wenn ja, gleich fertig einschalten */
  const pruefen = useCallback(
    async (vomKnopf: boolean) => {
      if (!pushMoeglich()) return;
      const p = Notification.permission;
      if (p === "granted") {
        setLaeuft(true);
        const s = await pushEinschalten(api).catch(() => "aus" as const);
        setLaeuft(false);
        if (s === "an") fertig();
        else if (vomKnopf) zeigeHinweis("Hat nicht geklappt – bitte gleich nochmal probieren.");
        return;
      }
      if (p === "default") {
        // Sperre aufgehoben, aber das Handy will einmal gefragt werden – das geht nur nach einem Tipp
        setLage("fast");
        setOffen(true);
        return;
      }
      if (vomKnopf) setLage("noch");
    },
    [api, fertig, zeigeHinweis]
  );

  // Öffnen auf Zuruf (Einstellungen, Herz/Erinnerung, Willkommen)
  useEffect(
    () =>
      freigabeHilfeAbo((g) => {
        warten(true);
        // Erst aufgehen, wenn z. B. die Erinnerungs-Frage ganz zu ist (sonst nähme ihr Schritt zurück unser Fenster mit)
        wennVerlaufRuhig(() => {
          setGrund(g);
          setLage("gesperrt");
          setAndererWeg(false);
          setOffen(true);
        });
      }),
    []
  );

  // Welcher Weg passt zu diesem Handy? Installierte App ab Android 13: Sperre sitzt in der App-Info, sonst in Chrome
  useEffect(() => {
    if (!offen) return;
    const installiert = matchMedia("(display-mode: standalone)").matches;
    androidVersion().then((v) => setWeg(installiert && (v == null || v >= 13) ? "app-info" : "chrome"));
  }, [offen]);

  // Zurück aus den Handy-Einstellungen (oder App neu gestartet): selbst nachsehen
  useEffect(() => {
    const start = setTimeout(() => {
      if (wartet()) void pruefen(false);
    }, 0);
    const sichtbar = () => {
      if (document.visibilityState === "visible" && wartet()) void pruefen(false);
    };
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      clearTimeout(start);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }, [pruefen]);

  const zuMachen = () => {
    setOffen(false);
    // Schritte geschlossen: beim Zurückkommen trotzdem noch nachsehen (vielleicht wird gerade erlaubt).
    // „Fast geschafft“ bewusst weggeklickt: nicht bei jedem Start wieder aufmachen
    if (lage === "fast") warten(false);
  };

  const host = typeof location !== "undefined" ? location.host : "wo-ist-was-los.vercel.app";
  const appInfo = [
    <>Zum <strong>Startbildschirm</strong> wechseln.</>,
    <>
      <strong>Lange</strong> auf das Symbol <strong>„Wo is wos los?“</strong> drücken.
    </>,
    <>
      <strong>„App-Info“</strong> (oder das kleine <strong>ⓘ</strong>) antippen.
    </>,
    <>
      <strong>„Benachrichtigungen“</strong> antippen und <strong>einschalten</strong>.
    </>,
    <>Zurück in diese App – den Rest erledigt sie selbst.</>,
  ];
  const chrome = [
    <>
      Die App <strong>Chrome</strong> öffnen (das bunte, runde Symbol).
    </>,
    <>
      Oben rechts auf <strong>⋮</strong> (drei Punkte) → <strong>„Einstellungen“</strong>.
    </>,
    <>
      <strong>„Website-Einstellungen“</strong> → <strong>„Alle Websites“</strong>.
    </>,
    <>
      <strong>„{host}“</strong> antippen, dann noch einmal die Zeile <strong>„https://{host}“</strong>.
    </>,
    <>
      <strong>„Benachrichtigungen“</strong> antippen und den Schalter <strong>„Benachrichtigungen zulassen“</strong>{" "}
      einschalten.
    </>,
    <>Zurück in diese App – den Rest erledigt sie selbst.</>,
  ];

  return (
    <UntenBlatt
      offen={offen}
      titel={lage === "fast" ? "Fast geschafft!" : "Benachrichtigungen erlauben"}
      schliessen={zuMachen}
      ebene="z-[75]"
      fuss={
        lage === "fast" ? (
          <button
            type="button"
            disabled={laeuft}
            onClick={async () => {
              setLaeuft(true);
              const s = await pushEinschalten(api).catch(() => "aus" as const);
              setLaeuft(false);
              if (s === "an") fertig();
              else if (s === "blockiert") setLage("gesperrt");
            }}
            className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-see text-lg font-bold text-auf-see shadow-karte disabled:opacity-60"
          >
            <BellRing className="h-6 w-6" /> {laeuft ? "Einen Moment …" : "Jetzt erlauben"}
          </button>
        ) : (
          <button
            type="button"
            disabled={laeuft}
            onClick={() => void pruefen(true)}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl font-semibold text-see ring-2 ring-see disabled:opacity-60"
          >
            <RefreshCw aria-hidden className={`h-5 w-5 ${laeuft ? "animate-spin" : ""}`} /> Hab&apos;s erlaubt – nachsehen
          </button>
        )
      }
    >
      {lage === "fast" ? (
        <p className="flex gap-3 rounded-2xl bg-see-zart p-4 text-[1.05rem] leading-snug">
          <CheckCircle2 aria-hidden className="mt-0.5 h-6 w-6 shrink-0 text-see" />
          <span>Die Sperre ist weg. Tipp noch auf „Jetzt erlauben“ und dann beim Handy auf „Zulassen“.</span>
        </p>
      ) : (
        <div className="flex flex-col gap-3 pb-1">
          <p className="text-[1.05rem] leading-snug">
            Dein Handy hat die Benachrichtigungen für diese App <strong>gesperrt</strong>. Direkt hinspringen darf die App leider nicht – so geht
            es in ein paar Schritten:
          </p>
          {grund === "erinnerung" && (
            <p className="rounded-2xl bg-see-zart px-4 py-3 font-semibold leading-snug text-see">
              Deine Erinnerung ist schon eingestellt – sie kommt, sobald die Benachrichtigungen erlaubt sind.
            </p>
          )}
          {lage === "noch" && (
            <p role="status" className="rounded-2xl bg-abendsonne-zart px-4 py-3 font-semibold leading-snug text-abendsonne">
              Noch gesperrt. Schau die Schritte nochmal durch – oder probier den anderen Weg unten.
            </p>
          )}
          <Schritte liste={weg === "app-info" ? appInfo : chrome} />
          <button
            type="button"
            aria-expanded={andererWeg}
            onClick={() => setAndererWeg((a) => !a)}
            className="flex min-h-12 items-center gap-2 self-start rounded-full px-1 font-semibold text-gedaempft"
          >
            <ChevronDown aria-hidden className={`h-5 w-5 transition-transform ${andererWeg ? "rotate-180" : ""}`} />
            Klappt nicht? {weg === "app-info" ? "Über Chrome" : "Über die App-Info"}
          </button>
          {andererWeg && <Schritte liste={weg === "app-info" ? chrome : appInfo} />}
        </div>
      )}
    </UntenBlatt>
  );
}
