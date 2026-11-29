"use client";

// Themen-Auswahl („Was?“): oben die Gruppe „Musik & Konzerte“ mit ihren Unterarten, darunter alle anderen Themen
// als Kacheln. Mit `zahlen` (Treffer pro Thema) erscheinen bei Musik nur die Richtungen, die es gerade gibt –
// nach Anzahl sortiert (Michi: „die Kategorien richten sich nach dem, was gefunden wurde“).
import { useState } from "react";
import { Check, ChevronDown, Music } from "lucide-react";
import { KATEGORIE_ICON } from "@/components/KategorieBild";
import { KATEGORIEN, MUSIK_GRUPPE, MUSIK_IDS, istMusik } from "@/lib/kategorien";

function Anzahl({ n, an }: { n: number | undefined; an: boolean }) {
  if (n == null) return null;
  return <span className={`text-[0.85rem] font-bold tabular-nums ${an ? "text-white/85" : n === 0 ? "text-gedaempft/50" : "text-gedaempft"}`}>{n}</span>;
}

/** Ein Thema als kleine Kachel: farbiges Symbol, Name (darf umbrechen), darunter die Anzahl – gewählt = in der Themenfarbe */
function Pille({ id, name, farbe, an, n, onClick }: { id: string; name: string; farbe: string; an: boolean; n?: number; onClick: () => void }) {
  const Icon = KATEGORIE_ICON[id];
  return (
    <button
      type="button"
      aria-pressed={an}
      onClick={onClick}
      className={`flex min-h-12 items-center gap-2 rounded-2xl px-2.5 py-1.5 text-left transition-colors ${
        an ? "text-white shadow" : `bg-flaeche ring-1 ring-linie hover:bg-flaeche-2 ${n === 0 ? "opacity-55" : ""}`
      }`}
      style={an ? { background: farbe } : undefined}
    >
      <Icon aria-hidden className="h-5 w-5 shrink-0" style={{ color: an ? "#fff" : farbe }} />
      <span className="min-w-0 flex-1">
        <span lang="de" className="block hyphens-auto text-[0.88rem] font-semibold leading-tight">
          {/* Weiches Trennzeichen: „Weihnachts-märkte“ bricht sauber um, statt über den Rand zu ragen */}
          {name.replace("Weihnachtsmärkte", "Weihnachts­märkte")}
        </span>
        {n != null && (
          <span className={`block text-[0.78rem] font-semibold ${an ? "text-white/85" : n === 0 ? "text-gedaempft/60" : "text-gedaempft"}`}>
            {n} Treffer
          </span>
        )}
      </span>
    </button>
  );
}

export function ThemenWahl({
  gewaehlt,
  aendern,
  zahlen,
  ohneSonstiges = false,
}: {
  gewaehlt: string[];
  aendern: (neu: string[]) => void;
  /** Treffer pro Thema (+ „musik“ gesamt) – ohne: alle Musikrichtungen zeigen */
  zahlen?: Record<string, number>;
  /** „Sonstiges“ weglassen (z. B. bei den Interessen) */
  ohneSonstiges?: boolean;
}) {
  const an = (id: string) => gewaehlt.includes(id);
  const umschalten = (id: string) => aendern(an(id) ? gewaehlt.filter((x) => x !== id) : [...gewaehlt, id]);

  const genres = KATEGORIEN.filter((k) => istMusik(k.id))
    .filter((k) => !zahlen || (zahlen[k.id] ?? 0) > 0 || an(k.id))
    // Meiste Treffer zuerst, „Weitere Konzerte“ (ohne erkennbare Richtung) immer zuletzt
    .sort((a, b) => Number(a.id === "konzert") - Number(b.id === "konzert") || (zahlen ? (zahlen[b.id] ?? 0) - (zahlen[a.id] ?? 0) : 0));
  const alleMusik = MUSIK_IDS.every((id) => an(id));
  const etwasMusik = MUSIK_IDS.some((id) => an(id));
  const musikUmschalten = () =>
    aendern(alleMusik ? gewaehlt.filter((x) => !istMusik(x)) : [...gewaehlt.filter((x) => !istMusik(x)), ...MUSIK_IDS]);
  const andere = KATEGORIEN.filter((k) => !istMusik(k.id) && !(ohneSonstiges && k.id === "sonstiges"));
  // Richtungen erst auf Wunsch zeigen (Michi: „Musik zusammengeklappt, aufklappbar“) – offen, wenn schon einzelne gewählt sind
  const [richtungenOffen, setRichtungenOffen] = useState(etwasMusik && !alleMusik);
  const vorschau = genres.slice(0, 3).map((k) => k.name.split(/,| & /)[0]).join(", ") + (genres.length > 3 ? " …" : "");

  return (
    <div className="flex flex-col gap-3">
      {/* ── Musik & Konzerte ── */}
      <div
        className="overflow-hidden rounded-3xl ring-1 ring-linie"
        style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${MUSIK_GRUPPE.farbe} 14%, var(--flaeche)) 0%, var(--flaeche) 70%)` }}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={alleMusik ? true : etwasMusik ? "mixed" : false}
          onClick={musikUmschalten}
          className="flex min-h-16 w-full items-center gap-2.5 px-3 text-left"
        >
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl shadow-sm"
            style={{ background: MUSIK_GRUPPE.farbe }}
          >
            <Music aria-hidden className="h-[1.35rem] w-[1.35rem] text-white" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[1.05rem] font-bold leading-tight">{MUSIK_GRUPPE.name}</span>
            <span className="block text-[0.8rem] leading-snug text-gedaempft">
              {alleMusik ? "Alle Richtungen" : etwasMusik ? "Einzelne Richtungen" : "Alles – oder unten wählen"}
            </span>
          </span>
          {zahlen && <Anzahl n={zahlen.musik ?? 0} an={false} />}
          <span
            aria-hidden
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${
              alleMusik ? "border-transparent text-white" : etwasMusik ? "border-current" : "border-linie"
            }`}
            style={alleMusik ? { background: MUSIK_GRUPPE.farbe } : etwasMusik ? { color: MUSIK_GRUPPE.farbe } : undefined}
          >
            {alleMusik ? <Check className="h-5 w-5" /> : etwasMusik ? <span className="h-1 w-3 rounded bg-current" /> : null}
          </span>
        </button>
        {genres.length > 0 ? (
          <>
            <button
              type="button"
              aria-expanded={richtungenOffen}
              onClick={() => setRichtungenOffen((o) => !o)}
              className="mx-2.5 mb-2.5 flex min-h-12 w-[calc(100%-1.25rem)] items-center gap-2 rounded-2xl bg-flaeche/80 px-3 text-left ring-1 ring-linie hover:bg-flaeche-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[0.95rem] font-semibold" style={{ color: MUSIK_GRUPPE.farbe }}>
                  {richtungenOffen ? "Richtungen zuklappen" : "Nach Richtung wählen"}
                </span>
                {!richtungenOffen && <span className="block truncate text-[0.8rem] text-gedaempft">{vorschau}</span>}
              </span>
              <ChevronDown
                aria-hidden
                className={`h-5 w-5 shrink-0 transition-transform ${richtungenOffen ? "rotate-180" : ""}`}
                style={{ color: MUSIK_GRUPPE.farbe }}
              />
            </button>
            {richtungenOffen && (
              <div className="grid grid-cols-2 gap-1.5 px-2.5 pb-2.5">
                {genres.map((k) => (
                  <Pille key={k.id} id={k.id} name={k.name} farbe={k.farbe} an={an(k.id)} n={zahlen?.[k.id]} onClick={() => umschalten(k.id)} />
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="px-3 pb-3 text-[0.9rem] text-gedaempft">Gerade keine Musik-Veranstaltungen mit diesen Filtern.</p>
        )}
      </div>

      {/* ── Alle anderen Themen ── */}
      <div className="grid grid-cols-2 gap-1.5">
        {andere.map((k) => (
          <Pille key={k.id} id={k.id} name={k.name} farbe={k.farbe} an={an(k.id)} n={zahlen?.[k.id]} onClick={() => umschalten(k.id)} />
        ))}
      </div>
    </div>
  );
}
