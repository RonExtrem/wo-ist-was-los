"use client";

// „Deine Suche“: die Karte mit der aktuellen Wahl und das Fenster von unten mit allen Filtern.
// Gleich auf „Suchen“ und auf der „Karte“ – eine Suche, ein Aussehen.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, CalendarSearch, Check, ChevronDown, Globe, LayoutGrid, ListFilter, LoaderCircle, MapPin, MoveHorizontal, Pencil, RotateCcw, Shapes, Sparkles, Tag, X } from "lucide-react";
import { useApp } from "@/lib/client/app-zustand";
import { useStunde } from "@/lib/client/use-stunde";
import { aufStunde, useZahlen } from "@/lib/client/use-zahlen";
import { UMKREISE, ZEITEN, suchZeitraum, type Suche } from "@/lib/client/suche";
import { ANSICHTEN, AnsichtWahl } from "@/components/EventListe";
import { StartpunktWahl } from "@/components/StartpunktWahl";
import { ThemenWahl } from "@/components/ThemenWahl";
import { KalenderBereich, tageZwischen } from "@/components/KalenderBereich";
import { UntenBlatt } from "@/components/UntenBlatt";
import { KATEGORIEN, MUSIK_GRUPPE, MUSIK_IDS, istMusik } from "@/lib/kategorien";
import { LAENDER, type NeuWahl } from "@/lib/event-typ";
import { REGIONEN, landVonRegion } from "@/lib/regionen";
import { wienTag } from "@/lib/datum";

const tagFmt = new Intl.DateTimeFormat("de-AT", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Vienna" });
const tagOhneWochentag = new Intl.DateTimeFormat("de-AT", { day: "numeric", month: "short", timeZone: "Europe/Vienna" });
/** „Sa., 26. Dez.“, „7.–9. Mai“ (gleicher Monat, passt in eine Zeile) bzw. „28. Dez. – 2. Jän.“ */
export function datumText(von: string, bis: string): string {
  const v = new Date(`${von}T12:00:00`);
  if (!bis || bis <= von) return tagFmt.format(v);
  const b = tagOhneWochentag.format(new Date(`${bis}T12:00:00`));
  if (von.slice(0, 7) === bis.slice(0, 7)) return `${Number(von.slice(8))}.–${b}`;
  return `${tagOhneWochentag.format(v)} – ${b}`;
}
/** Datum + Tage (YYYY-MM-DD) */
function plusTage(tag: string, n: number): string {
  const d = new Date(`${tag}T12:00:00`);
  d.setDate(d.getDate() + n);
  return wienTag(d);
}

/** Die Bereiche im Fenster „Deine Suche“ */
export type AbschnittId = "wo" | "wann" | "weit" | "was" | "darstellung";
export const FARBE: Record<AbschnittId, string> = {
  wo: "var(--see)",
  wann: "var(--abendsonne)",
  weit: "var(--laerche)",
  was: "#7C3AED",
  darstellung: "var(--gedaempft)",
};

/** Kleine Zahl im Knopf (wie viele Veranstaltungen) – 0 bleibt sichtbar, aber blass */
function Zahl({ n, an }: { n: number | undefined; an: boolean }) {
  if (n == null) return null;
  return (
    <span className={`text-[0.85rem] font-bold tabular-nums ${an ? "text-auf-see/85" : n === 0 ? "text-gedaempft/60" : "text-gedaempft"}`}>
      {n.toLocaleString("de-AT")}
    </span>
  );
}

function Chip({ an, onClick, children }: { an: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={an}
      className={`flex min-h-12 items-center gap-2 rounded-full px-4 text-[0.95rem] font-semibold transition-colors ${
        an ? "bg-see text-auf-see shadow" : "bg-flaeche text-foreground ring-1 ring-linie hover:bg-see-zart"
      }`}
    >
      {an && <Check aria-hidden className="-ml-1 h-4 w-4" />}
      {children}
    </button>
  );
}

/** „Nur neu dazugekommene“: seit dem letzten Nachtlauf oder zum Nachholen die letzten Tage (Wunsch von Michis Vater) */
const NEU_WAHL: { wert: NeuWahl; text: string }[] = [
  { wert: "nacht", text: "Seit heute Nacht" },
  { wert: 3, text: "Letzte 3 Tage" },
  { wert: 7, text: "Letzte Woche" },
];

export function neuText(neu: NeuWahl): string {
  if (neu === "nacht") return "Neu seit heute Nacht";
  if (neu === 1) return "Neu in den letzten 24 Stunden";
  if (neu === 7) return "Neu in der letzten Woche";
  return `Neu in den letzten ${neu} Tagen`;
}

/** Knöpfe „Seit heute Nacht | Letzte 3 Tage | Letzte Woche“ (ein Wert aus einer Mitteilung, z. B. 4 Tage, steht zusätzlich da) */
function NeuKnoepfe({ suche: s }: { suche: Suche }) {
  const optionen = s.neu && !NEU_WAHL.some((o) => o.wert === s.neu) ? [...NEU_WAHL, { wert: s.neu, text: s.neu === 1 ? "Letzte 24 Stunden" : `Letzte ${s.neu} Tage` }] : NEU_WAHL;
  return (
    <div className="flex flex-wrap gap-2">
      {optionen.map((o) => (
        <Chip key={o.wert} an={s.neu === o.wert} onClick={() => s.setze({ neu: String(o.wert) })}>
          {o.text}
        </Chip>
      ))}
    </div>
  );
}

/** Über der Ergebnisliste: welche „Neuen“ gerade gezeigt werden, umschaltbar und mit ✕ zum Entfernen */
export function NeuLeiste({ suche: s }: { suche: Suche }) {
  if (!s.neu) return null;
  return (
    <div className="mt-4 rounded-3xl bg-abendsonne-zart p-3 ring-1 ring-abendsonne/30">
      <div className="mb-2 flex items-center gap-2 pl-1">
        <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-abendsonne" />
        <p className="min-w-0 flex-1 font-bold leading-tight">Nur neu dazugekommene</p>
        <button
          type="button"
          onClick={() => s.setze({ neu: null })}
          aria-label="„Nur neu dazugekommene“ ausschalten"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-flaeche"
        >
          <X aria-hidden className="h-5 w-5" />
        </button>
      </div>
      <NeuKnoepfe suche={s} />
    </div>
  );
}

/** Schalter-Zeile (an/aus) – z. B. „Nur gratis“, „Mehrere Termine zusammenfassen“ */
export function Schalter({
  an,
  onClick,
  icon: Icon,
  farbe,
  text,
  unten,
}: {
  an: boolean;
  onClick: () => void;
  icon: typeof MapPin;
  farbe: string;
  text: string;
  unten?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={an}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-flaeche-2 px-3 text-left ring-1 ring-linie"
    >
      <Icon aria-hidden className="h-5 w-5 shrink-0" style={{ color: farbe }} />
      <span className="min-w-0 flex-1 text-[0.95rem] font-semibold">
        {text}
        {unten && <span className="block text-[0.85rem] font-normal text-gedaempft">{unten}</span>}
      </span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${an ? "bg-see" : "bg-linie"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${an ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}

/** Eine Zeile in der Karte „Deine Suche“: farbiges Symbol + aktuelle Wahl */
function Wahl({ icon: Icon, farbe, wert }: { icon: typeof MapPin; farbe: string; wert: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: farbe }}>
        <Icon aria-hidden className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 text-[0.98rem] font-semibold leading-snug hyphens-auto [overflow-wrap:break-word]">{wert}</span>
    </span>
  );
}

/** Ein aufklappbarer Bereich im Fenster „Deine Suche“: Kopf zeigt Frage + aktuelle Wahl, nur einer ist offen */
function Abschnitt({
  id,
  offen,
  umklappen,
  icon: Icon,
  frage,
  wert,
  children,
}: {
  id: AbschnittId;
  offen: boolean;
  umklappen: () => void;
  icon: typeof MapPin;
  frage: string;
  wert: string;
  children: ReactNode;
}) {
  const farbe = FARBE[id];
  return (
    <section data-abschnitt={id} className="border-b border-linie last:border-b-0">
      <button type="button" aria-expanded={offen} onClick={umklappen} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm" style={{ background: farbe }}>
          <Icon aria-hidden className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9rem] font-bold leading-tight" style={{ color: farbe }}>
            {frage}
          </span>
          <span className="block text-[1.05rem] font-semibold leading-snug hyphens-auto [overflow-wrap:break-word]">{wert}</span>
        </span>
        <ChevronDown aria-hidden className={`h-6 w-6 shrink-0 text-gedaempft transition-transform ${offen ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {offen && (
          <motion.div
            key="inhalt"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18 }}
            className="pb-4"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Texte für Karte, Fenster-Köpfe und die mitlaufende Zeile „Deine Auswahl“ */
export function useSuchTexte(s: Suche) {
  const { startpunkt } = useApp();
  const ortText = startpunkt.art === "daheim" ? `Daheim · ${startpunkt.name.replace(" an der Drau", "")}` : startpunkt.name;
  const zeitText = s.zeit === "datum" ? datumText(s.datum, s.bisDatum) : (ZEITEN.find((z) => z.id === s.zeit)?.text ?? "");
  const regionName = (id: string) => REGIONEN[landVonRegion(id) ?? ""]?.liste.find((r) => r.id === id)?.name ?? id;
  const umkreisText = s.radius === "alle" ? "Alle Entfernungen" : s.radius === "5" ? "Nur im Ort" : `Bis ${s.radius} km`;
  // Gewählte Gebiete: Bundesländer + ganze Länder (ohne gewähltes Bundesland)
  const gebiete = [
    ...s.region.map(regionName),
    ...s.land.filter((l) => !s.region.some((r) => landVonRegion(r) === l)).map((l) => LAENDER[l]?.name ?? l),
  ];
  const weitText = gebiete.length
    ? s.radius === "alle"
      ? gebiete.length === 1
        ? `Ganz ${gebiete[0]}`
        : gebiete.join(", ")
      : `${umkreisText} · ${gebiete.join(", ")}`
    : umkreisText;
  const musikGewaehlt = MUSIK_IDS.filter((id) => s.kat.includes(id));
  const themenNamen = [
    ...(musikGewaehlt.length === MUSIK_IDS.length ? [MUSIK_GRUPPE.name] : musikGewaehlt.map((id) => KATEGORIEN.find((k) => k.id === id)?.name ?? id)),
    ...s.kat.filter((id) => !istMusik(id)).map((id) => KATEGORIEN.find((k) => k.id === id)?.name ?? id),
  ];
  const wasText = themenNamen.length === 0 ? "Alle Themen" : themenNamen.length === 1 ? themenNamen[0] : `${themenNamen.length} Themen`;
  // Lange Themennamen in der Zeile kürzen: „Advent & Weihnachtsmärkte“ → „Advent“, „DJ, Electronic & Party“ → „DJ“
  const kurz = (name: string) => (name.length > 14 ? name.split(/,| & /)[0] : name);
  const auswahl = [
    ortText,
    weitText,
    zeitText,
    themenNamen.length > 4 ? `${themenNamen.length} Themen` : themenNamen.map(kurz).join(", "),
    s.gratis ? "Nur gratis" : null,
    s.neu ? (s.neu === "nacht" ? "Neu seit heute Nacht" : "Nur neue") : null,
  ].filter((x): x is string => !!x);
  return { ortText, zeitText, weitText, wasText, gebiete, regionName, auswahl };
}

/** Zustand des Fensters: offen? welcher Bereich? welches Land zeigt seine Bundesländer? */
export function useSuchFensterZustand(s: Suche) {
  const [offen, setOffen] = useState(false);
  const [abschnitt, setAbschnitt] = useState<AbschnittId | null>(null);
  const [landAuf, setLandAuf] = useState<string | null>(null);
  // Bei „Wie weit?“ ist das gewählte Land gleich aufgeklappt
  const erstesLand = landVonRegion(s.region[0] ?? "") ?? s.land.find((l) => REGIONEN[l]) ?? null;
  const oeffnen = (a: AbschnittId | null) => {
    setAbschnitt(a);
    if (a === "weit") setLandAuf(erstesLand);
    setOffen(true);
  };
  const umklappen = (a: AbschnittId) => {
    if (a === "weit" && abschnitt !== "weit") setLandAuf(erstesLand);
    setAbschnitt((o) => (o === a ? null : a));
  };
  return { offen, schliessen: () => setOffen(false), oeffnen, abschnitt, umklappen, landAuf, setLandAuf };
}
export type SuchFensterZustand = ReturnType<typeof useSuchFensterZustand>;

/** Umschalter für den Suchtext: überall suchen oder nur in der eingestellten Suche */
export function ModusWahl({ nurAuswahl, setzeModus }: { nurAuswahl: boolean; setzeModus: (m: "ueberall" | "auswahl") => void }) {
  return (
    <div role="group" aria-label="Wo suchen?" className="flex w-full rounded-full bg-flaeche p-1 ring-1 ring-linie">
      {(
        [
          { id: "ueberall", text: "Überall", Icon: Globe },
          { id: "auswahl", text: "In meiner Auswahl", Icon: ListFilter },
        ] as const
      ).map(({ id, text, Icon }) => {
        const an = (id === "auswahl") === nurAuswahl;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={an}
            onClick={() => setzeModus(id)}
            className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[0.9rem] font-semibold transition-colors ${
              an ? "bg-see text-auf-see shadow" : "text-gedaempft hover:text-foreground"
            }`}
          >
            <Icon aria-hidden className="h-5 w-5" /> {text}
          </button>
        );
      })}
    </div>
  );
}

/** Eigenes Datum: Kalender wie bei Booking – ein Tag oder erster bis letzter Tag */
function DatumWahl({ suche: s }: { suche: Suche }) {
  const heute = wienTag(new Date());
  const max = plusTage(heute, 366);
  const tage = s.bisDatum && s.bisDatum > s.datum ? tageZwischen(s.datum, s.bisDatum) + 1 : 1;
  // Weit in der Zukunft sind oft erst wenige Veranstaltungen eingetragen
  const weitWeg = s.datum && tageZwischen(heute, s.datum) > 60;
  return (
    <div className="mt-3 rounded-2xl bg-flaeche-2 p-3 ring-1 ring-linie">
      <p className="mb-3 rounded-xl bg-flaeche px-3 py-2 text-center text-[1.05rem] font-bold" aria-live="polite">
        {datumText(s.datum, s.bisDatum)}
        <span className="ml-1.5 font-normal text-gedaempft">{tage === 1 ? "· ein Tag" : `· ${tage} Tage`}</span>
      </p>
      <KalenderBereich von={s.datum} bis={s.bisDatum} min={heute} max={max} aendern={(von, bis) => s.setzeDatum(von, bis)} />
      {weitWeg && (
        <p className="mt-3 rounded-xl bg-abendsonne-zart p-3 text-[0.92rem] leading-snug text-abendsonne">
          So weit im Voraus sind oft erst wenige Veranstaltungen eingetragen – die meisten Veranstalter melden ihre Termine erst ein paar Wochen
          vorher. Am besten in ein paar Wochen nochmal reinschauen.
        </p>
      )}
    </div>
  );
}

/** Die Karte „Deine Suche“ – antippen öffnet das Fenster */
export function SuchKarte({
  suche,
  oeffnen,
  schwebend = false,
  kompakt = false,
  dataTour,
}: {
  suche: Suche;
  oeffnen: () => void;
  /** über der Landkarte: halb durchsichtig mit Schatten */
  schwebend?: boolean;
  /** Eine schmale Zeile statt der Karte (Landkarte: verdeckt weniger) */
  kompakt?: boolean;
  dataTour?: string;
}) {
  const t = useSuchTexte(suche);
  if (kompakt) {
    const teile: { text: string; farbe: string }[] = [
      { text: t.ortText.replace("Daheim · ", ""), farbe: FARBE.wo },
      { text: t.weitText, farbe: FARBE.weit },
      { text: t.zeitText, farbe: FARBE.wann },
      { text: t.wasText, farbe: FARBE.was },
    ];
    return (
      <button
        type="button"
        data-tour={dataTour}
        onClick={oeffnen}
        aria-haspopup="dialog"
        aria-label={`Deine Suche: ${t.auswahl.join(", ").replace(/\.$/, "")}. Antippen zum Ändern`}
        className="flex w-full items-center gap-2 rounded-2xl bg-flaeche/85 py-1.5 pl-3 pr-1.5 text-left shadow-md ring-1 ring-linie backdrop-blur-md transition-transform active:scale-[0.99]"
      >
        <span className="line-clamp-3 min-w-0 flex-1 text-[0.92rem] font-semibold leading-snug">
          {teile.map((x, i) => {
            // Punkt + erstes Wort bleiben zusammen, sonst darf die Zeile überall umbrechen
            // (vorher war alles „nowrap“ – dann wurde „Alle Entfernungen“ rechts abgeschnitten statt in die 2. Zeile zu rutschen)
            const [erstes, ...rest] = x.text.split(" ");
            return (
              <span key={i} className="mr-2.5">
                <span className="whitespace-nowrap">
                  <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: x.farbe }} />
                  {erstes}
                </span>
                {rest.length > 0 && ` ${rest.join(" ")}`}{" "}
              </span>
            );
          })}
        </span>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-see px-3 py-2 text-[0.88rem] font-bold text-auf-see">
          <Pencil aria-hidden className="h-4 w-4" /> Ändern
        </span>
      </button>
    );
  }
  return (
    <button
      type="button"
      data-tour={dataTour}
      onClick={oeffnen}
      aria-haspopup="dialog"
      aria-label={`Deine Suche: ${t.auswahl.join(", ").replace(/\.$/, "")}. Antippen zum Ändern`}
      className={`block w-full rounded-3xl p-3 text-left ring-1 ring-linie transition-transform active:scale-[0.99] ${
        schwebend ? "bg-flaeche/95 shadow-md backdrop-blur" : "shadow-sm"
      }`}
      style={
        schwebend ? undefined : { background: "linear-gradient(150deg, color-mix(in oklab, var(--see) 10%, var(--flaeche)) 0%, var(--flaeche) 75%)" }
      }
    >
      <span className="mb-2 flex items-center gap-2">
        <span className={`flex-1 font-titel leading-tight ${schwebend ? "text-[1.1rem]" : "text-[1.25rem]"}`}>Deine Suche</span>
        <span className="flex items-center gap-1 rounded-full bg-see px-3 py-1.5 text-[0.9rem] font-bold text-auf-see">
          <Pencil aria-hidden className="h-4 w-4" /> Ändern
        </span>
      </span>
      <span className="grid grid-cols-2 gap-x-3 gap-y-2">
        <Wahl icon={MapPin} farbe={FARBE.wo} wert={t.ortText} />
        <Wahl icon={MoveHorizontal} farbe={FARBE.weit} wert={t.weitText} />
        <Wahl icon={CalendarDays} farbe={FARBE.wann} wert={t.zeitText} />
        <Wahl icon={Shapes} farbe={FARBE.was} wert={t.wasText} />
      </span>
    </button>
  );
}

/** Das Fenster „Deine Suche“: alle Filter an einem Ort, die Seite dahinter bewegt sich nicht */
export function SuchFenster({
  suche: s,
  zustand: f,
  fussText,
  laedt,
  mitDarstellung = false,
  woZusatz,
}: {
  suche: Suche;
  zustand: SuchFensterZustand;
  /** Text am großen Knopf unten, z. B. „312 Veranstaltungen anzeigen“ */
  fussText: string;
  laedt: boolean;
  /** Bereich „Darstellung“ (Liste/Kacheln, Termine zusammenfassen) – nur bei „Suchen“ */
  mitDarstellung?: boolean;
  /** Zusätzliche Knöpfe unter „Wo?“ (Karte: „Auf der Karte antippen“) */
  woZusatz?: ReactNode;
}) {
  const { startpunkt, einstellungen, setzeEinstellungen } = useApp();
  const t = useSuchTexte(s);
  const inhalt = useRef<HTMLDivElement>(null);
  const { abschnitt, landAuf, setLandAuf } = f;

  const stunde = useStunde();
  const basis = useMemo(() => {
    if (!stunde) return null;
    const { von, bis } = suchZeitraum(s.zeit, s.datum, s.bisDatum);
    return { von: aufStunde(von), bis: aufStunde(bis) };
  }, [stunde, s.zeit, s.datum, s.bisDatum]);

  // Zahlen pro Land und Bundesland (ganzes Gebiet – ersetzt den Umkreis), nur wenn „Wie weit?“ offen ist.
  // Auf die Stunde gerundet, sonst springen die Knöpfe bei jedem Antippen.
  const z = useZahlen(
    f.offen && abschnitt === "weit" && basis
      ? { ...basis, kat: s.kat.join(","), gratis: s.gratis ? "1" : "", q: s.q, neu: s.neu ? String(s.neu) : "" }
      : null
  );
  // Treffer pro Thema (mit allen übrigen Filtern) – nur wenn „Was?“ offen ist
  const themenZahlen = useZahlen(
    f.offen && abschnitt === "was" && basis
      ? {
          lat: String(startpunkt.lat),
          lng: String(startpunkt.lng),
          radius: s.radius === "alle" ? "alle" : String(Number(s.radius) || 50),
          ...basis,
          land: s.land.join(","),
          region: s.region.join(","),
          gratis: s.gratis ? "1" : "",
          q: s.q,
          neu: s.neu ? String(s.neu) : "",
        }
      : null,
    "/api/kategorien"
  );

  // Geöffneten Bereich im Fenster nach oben holen, wenn er zu weit unten (oder schon oben weg) ist –
  // nur das Fenster scrollt, nie die Seite.
  useEffect(() => {
    if (!f.offen || !abschnitt) return;
    const r = requestAnimationFrame(() => {
      const box = inhalt.current;
      const el = box?.querySelector(`[data-abschnitt="${abschnitt}"]`);
      if (!box || !el) return;
      const abstand = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      if (abstand < -4 || abstand > box.clientHeight * 0.45) box.scrollTo({ top: box.scrollTop + abstand, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(r);
  }, [f.offen, abschnitt]);

  const zusammenfassen = einstellungen.termineZusammenfassen !== false;
  const darstellungText = `${ANSICHTEN.find((a) => a.id === einstellungen.ansicht)?.text ?? "Kacheln"} · ${
    zusammenfassen ? "Termine zusammengefasst" : "jeder Termin einzeln"
  }`;

  return (
    <UntenBlatt
      offen={f.offen}
      titel="Deine Suche"
      schliessen={f.schliessen}
      inhaltRef={inhalt}
      fuss={
        <button
          type="button"
          onClick={f.schliessen}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-see px-4 text-lg font-bold text-auf-see shadow"
        >
          {laedt && <LoaderCircle aria-hidden className="h-5 w-5 animate-spin" />}
          {fussText}
        </button>
      }
    >
      <Abschnitt id="wo" offen={abschnitt === "wo"} umklappen={() => f.umklappen("wo")} icon={MapPin} frage="Wo?" wert={t.ortText}>
        <StartpunktWahl
          titel="Von wo aus suchen? Ort, Postleitzahl oder Standort"
          andererOrtText="Ort oder PLZ wählen …"
          // Ort gewählt → zuerst nur zeigen, was dort selbst los ist; „Wie weit?“ macht es wieder größer
          nachOrtWahl={() => s.setze({ radius: "5", region: null, land: null })}
        />
        {woZusatz}
      </Abschnitt>

      <Abschnitt id="wann" offen={abschnitt === "wann"} umklappen={() => f.umklappen("wann")} icon={CalendarDays} frage="Wann?" wert={t.zeitText}>
        <div className="flex flex-wrap gap-2">
          {ZEITEN.map((zt) => (
            <Chip key={zt.id} an={s.zeit === zt.id} onClick={() => s.setze({ zeit: zt.id, datum: null, bisdatum: null })}>
              {zt.text}
            </Chip>
          ))}
          <Chip an={s.zeit === "datum"} onClick={() => s.zeit !== "datum" && s.setzeDatum(wienTag(new Date()), null)}>
            <CalendarSearch aria-hidden className="h-4 w-4" /> Datum wählen
          </Chip>
        </div>
        {s.zeit === "datum" && <DatumWahl suche={s} />}
      </Abschnitt>

      <Abschnitt id="weit" offen={abschnitt === "weit"} umklappen={() => f.umklappen("weit")} icon={MoveHorizontal} frage="Wie weit?" wert={t.weitText}>
        <p className="mb-2 text-[0.9rem] font-semibold text-gedaempft">Umkreis um {t.ortText.replace("Daheim · ", "")}</p>
        <div className="flex flex-wrap gap-2">
          {UMKREISE.map((u) => (
            // Ein Umkreis sucht wieder ab dem Startpunkt – gewählte Länder/Bundesländer fallen dann weg
            <Chip key={u} an={s.radius === u && !s.region.length} onClick={() => s.setze({ radius: u, region: null, land: null })}>
              {u === "alle" ? "Alle" : u === "5" ? "Nur im Ort" : `${u} km`}
            </Chip>
          ))}
        </div>

        <p className="mb-2 mt-5 flex items-center gap-1.5 text-[0.9rem] font-semibold text-gedaempft">
          <Globe aria-hidden className="h-4 w-4" /> Oder ein ganzes Land bzw. Bundesland
        </p>
        <ul className="flex flex-col gap-2">
          {Object.entries(LAENDER).map(([id, l]) => {
            const regionen = REGIONEN[id];
            const eigene = s.region.filter((r) => landVonRegion(r) === id);
            const ganz = s.land.includes(id) && eigene.length === 0;
            const aktiv = ganz || eigene.length > 0;
            // Land ohne Bundesländer (Slowenien): ein einfacher Schalter
            if (!regionen)
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={ganz}
                    onClick={() => s.ganzesLandUmschalten(id)}
                    className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left ring-1 transition-colors ${
                      ganz ? "bg-see text-auf-see ring-see" : "bg-flaeche-2 ring-linie"
                    }`}
                  >
                    <span aria-hidden className="text-xl">{l.flagge}</span>
                    <span className="min-w-0 flex-1 font-semibold">Ganz {l.name}</span>
                    <Zahl n={z ? (z[id] ?? 0) : undefined} an={ganz} />
                    {ganz && <Check aria-hidden className="h-5 w-5" />}
                  </button>
                </li>
              );
            const auf = landAuf === id;
            return (
              <li key={id} className={`overflow-hidden rounded-2xl ring-1 ${aktiv ? "ring-see" : "ring-linie"} bg-flaeche-2`}>
                <button
                  type="button"
                  aria-expanded={auf}
                  onClick={() => setLandAuf(auf ? null : id)}
                  className="flex min-h-14 w-full items-center gap-3 px-3 text-left"
                >
                  <span aria-hidden className="text-xl">{l.flagge}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{l.name}</span>
                    <span className={`block text-[0.85rem] ${aktiv ? "font-semibold text-see" : "text-gedaempft"}`}>
                      {ganz ? `Ganz ${l.name}` : eigene.length ? eigene.map(t.regionName).join(", ") : `${regionen.titel} wählen`}
                    </span>
                  </span>
                  <Zahl n={z ? (z[id] ?? 0) : undefined} an={false} />
                  <ChevronDown aria-hidden className={`h-5 w-5 shrink-0 text-gedaempft transition-transform ${auf ? "rotate-180" : ""}`} />
                </button>
                {auf && (
                  <div className="grid grid-cols-2 gap-1.5 px-2.5 pb-2.5">
                    <button
                      type="button"
                      aria-pressed={ganz}
                      onClick={() => s.ganzesLandUmschalten(id)}
                      className={`col-span-2 flex min-h-12 items-center gap-2 rounded-xl px-3 text-left font-semibold ring-1 transition-colors ${
                        ganz ? "bg-see text-auf-see ring-see" : "bg-flaeche ring-linie"
                      }`}
                    >
                      {ganz && <Check aria-hidden className="h-4 w-4" />}
                      <span className="flex-1">Ganz {l.name}</span>
                      <Zahl n={z ? (z[id] ?? 0) : undefined} an={ganz} />
                    </button>
                    {regionen.liste.map((r) => {
                      const an = s.region.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          aria-pressed={an}
                          onClick={() => s.regionUmschalten(r.id)}
                          className={`flex min-h-12 items-center gap-1.5 rounded-xl px-2.5 text-left ring-1 transition-colors ${
                            an ? "bg-see text-auf-see ring-see" : "bg-flaeche ring-linie"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span lang="de" className="block hyphens-auto text-[0.92rem] font-semibold leading-tight">
                              {r.name}
                            </span>
                            {z && (
                              <span className={`block text-[0.78rem] font-semibold ${an ? "text-auf-see/85" : "text-gedaempft"}`}>
                                {(z[r.id] ?? 0).toLocaleString("de-AT")}
                              </span>
                            )}
                          </span>
                          {an && <Check aria-hidden className="h-4 w-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {t.gebiete.length > 0 && (
          <p className="mt-3 text-[0.9rem] text-gedaempft">Bei einem Land oder Bundesland wird das ganze Gebiet gezeigt. Ein Umkreis oben hebt das wieder auf.</p>
        )}
      </Abschnitt>

      <Abschnitt id="was" offen={abschnitt === "was"} umklappen={() => f.umklappen("was")} icon={Shapes} frage="Was?" wert={t.wasText}>
        <p className="mb-2 px-1 text-[0.9rem] text-gedaempft">Nichts angetippt = alle Themen. Die Zahl zeigt, wie viele es gerade gibt.</p>
        <ThemenWahl gewaehlt={s.kat} aendern={(neuKat) => s.setze({ kat: neuKat.join(",") || null })} zahlen={themenZahlen} />
      </Abschnitt>

      <div className="py-3">
        <Schalter
          an={s.gratis}
          onClick={() => s.setze({ gratis: s.gratis ? null : "1" })}
          icon={Tag}
          farbe="var(--see)"
          text="Nur gratis"
          unten={s.gratis ? "Nur Veranstaltungen ohne Eintritt" : "Auch mit Eintritt"}
        />
        <div className="mt-2">
          <Schalter
            an={!!s.neu}
            // Neues kann weit voraus liegen – darum beim Einschalten gleich ein ganzes Jahr (außer bei eigenem Datum)
            onClick={() => s.setze(s.neu ? { neu: null } : { neu: "nacht", ...(s.zeit === "datum" ? {} : { zeit: "jahr" }) })}
            icon={Sparkles}
            farbe="var(--abendsonne)"
            text="Nur neu dazugekommene"
            unten={s.neu ? neuText(s.neu) : "Alles, auch schon länger Eingetragenes"}
          />
          {s.neu && (
            <div className="mt-2 pl-1">
              <NeuKnoepfe suche={s} />
            </div>
          )}
        </div>
      </div>

      {mitDarstellung && (
        <Abschnitt
          id="darstellung"
          offen={abschnitt === "darstellung"}
          umklappen={() => f.umklappen("darstellung")}
          icon={LayoutGrid}
          frage="Darstellung"
          wert={darstellungText}
        >
          <div className="flex flex-col gap-2">
            <AnsichtWahl className="w-full" />
            <Schalter
              an={zusammenfassen}
              onClick={() => setzeEinstellungen({ termineZusammenfassen: !zusammenfassen })}
              icon={CalendarDays}
              farbe="var(--abendsonne)"
              text="Mehrere Termine zusammenfassen"
              unten={zusammenfassen ? "Gleiche Veranstaltung nur einmal, mit „weitere Termine“" : "Jeder Termin einzeln"}
            />
          </div>
        </Abschnitt>
      )}

      {s.etwasGefiltert && (
        <button
          type="button"
          onClick={s.zuruecksetzen}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl font-semibold text-see ring-1 ring-linie"
        >
          <RotateCcw aria-hidden className="h-4 w-4" /> Alles zurücksetzen
        </button>
      )}
    </UntenBlatt>
  );
}
