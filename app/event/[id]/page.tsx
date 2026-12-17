import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, CalendarPlus, ChevronDown, MapPin, Ticket, TriangleAlert, Languages } from "lucide-react";
import { ladeEvent, ladeWeitereTermine } from "@/lib/events-server";
import { beschreibungSauber } from "@/lib/beschreibung";
import { KategorieBild, kategorieInfo, KATEGORIE_ICON } from "@/components/KategorieBild";
import { LAENDER } from "@/lib/event-typ";
import { laengerLaufend, laeuftGerade, tagText, zeitText } from "@/lib/datum";
import { DetailAktionen, ZurueckKnopf, DetailBild } from "./DetailAktionen";
import { FahrzeitZeile, WetterKasten } from "./Unterwegs";

// Titel im Browser-Tab, beim Teilen und in der Liste der offenen Apps: der Name der Veranstaltung
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const e = await ladeEvent(id);
  return e ? { title: `${e.titel} – Wo is wos los?` } : {};
}

export default function EventSeite({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-8 text-gedaempft">Wird geladen …</div>}>
      <EventInhalt params={params} />
    </Suspense>
  );
}

async function EventInhalt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await ladeEvent(id);
  if (!e) notFound();
  const weitere = await ladeWeitereTermine(e);
  const beschreibung = e.kurzbeschreibung ? beschreibungSauber(e.kurzbeschreibung) : null;

  const hauptKat = e.kategorien[0] ?? "sonstiges";
  const sprache = { it: "Italienisch", sl: "Slowenisch", en: "Englisch" }[e.originalsprache];

  return (
    <main className="mx-auto w-full max-w-xl flex-1">
      <div className="relative h-64 w-full overflow-hidden sm:rounded-b-[2rem]">
        {e.bildUrl ? <DetailBild src={e.bildUrl} kategorie={hauptKat} /> : <KategorieBild kategorie={hauptKat} className="h-full w-full" />}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-background" />
        <div className="absolute left-4 top-[calc(env(safe-area-inset-top)+1rem)]">
          <ZurueckKnopf />
        </div>
      </div>

      <div className="relative -mt-10 px-5">
        <div className="flex flex-wrap gap-2">
          {e.kategorien.map((k) => {
            const info = kategorieInfo(k);
            const Icon = KATEGORIE_ICON[info.id];
            return (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-full bg-flaeche px-3 py-1.5 text-[0.85rem] font-bold shadow-sm ring-1 ring-linie" style={{ color: info.farbe }}>
                <Icon aria-hidden className="h-4 w-4" /> {info.name}
              </span>
            );
          })}
        </div>

        <h1 className={`font-titel mt-3 text-[1.75rem] leading-tight hyphens-auto [overflow-wrap:anywhere] ${e.status === "abgesagt" ? "line-through opacity-60" : ""}`}>{e.titel}</h1>

        {(e.sicherheit === "unsicher" || e.status !== "aktiv") && (
          <div className="mt-4 flex gap-3 rounded-2xl bg-abendsonne-zart p-4 text-abendsonne">
            <TriangleAlert aria-hidden className="mt-0.5 h-6 w-6 shrink-0" />
            <p className="font-semibold">
              {e.status === "verschwunden" || e.status === "abgesagt"
                ? "Dieses Event steht nicht mehr auf der Originalseite – möglicherweise abgesagt. Bitte dort nachschauen."
                : e.status === "geaendert"
                  ? "Der Termin wurde geändert. Bitte auf der Originalseite prüfen."
                  : "Das Datum war auf der Seite nicht ganz eindeutig. Bitte auf der Originalseite prüfen."}
            </p>
          </div>
        )}

        <div className="mt-5 divide-y divide-linie rounded-3xl bg-flaeche shadow-karte ring-1 ring-linie">
          <div className="flex gap-4 p-4">
            <CalendarDays aria-hidden className="mt-0.5 h-6 w-6 shrink-0 text-see" />
            <div>
              <p className="text-lg font-semibold">{laeuftGerade(e) ? "Läuft gerade" : tagText(e.beginn)}</p>
              <p className="text-gedaempft">{zeitText(e)}</p>
              {laeuftGerade(e) && laengerLaufend(e) && (
                <p className="mt-1 w-fit rounded-lg bg-laerche/15 px-2 py-0.5 font-semibold text-laerche">{laengerLaufend(e)!.text}</p>
              )}
            </div>
          </div>
          {weitere.length > 0 && (
            // Gleiche Veranstaltung an anderen Tagen – zum Aufklappen (ohne JavaScript: details/summary)
            <details className="group bg-abendsonne-zart">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 p-4 text-abendsonne [&::-webkit-details-marker]:hidden">
                <CalendarPlus aria-hidden className="h-6 w-6 shrink-0" />
                <span className="flex-1">
                  <span className="block text-lg font-semibold">
                    {weitere.length === 1 ? "Noch 1 weiterer Termin" : `Noch ${weitere.length} weitere Termine`}
                  </span>
                  <span className="block text-[0.95rem]">Diese Veranstaltung gibt es auch an anderen Tagen – antippen</span>
                </span>
                <ChevronDown aria-hidden className="h-6 w-6 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="flex flex-col gap-1.5 px-4 pb-4">
                {weitere.map((w) => (
                  <li key={w.id}>
                    <Link
                      href={`/event/${w.id}`}
                      className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-flaeche px-4 ring-1 ring-linie hover:bg-see-zart"
                    >
                      <span className="font-semibold">{tagText(w.beginn)}</span>
                      <span className="truncate text-gedaempft">{zeitText(w)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="flex gap-4 p-4">
            <MapPin aria-hidden className="mt-0.5 h-6 w-6 shrink-0 text-see" />
            <div className="min-w-0">
              <p className="text-lg font-semibold">
                {e.land !== "AT" && <span aria-hidden>{LAENDER[e.land].flagge} </span>}
                {e.ortName}
              </p>
              {e.adresse && <p className="text-gedaempft">{e.adresse}</p>}
              {e.lat != null && e.lng != null && <FahrzeitZeile lat={e.lat} lng={e.lng} />}
            </div>
          </div>
          {(e.preisText || e.gratis) && (
            <div className="flex gap-4 p-4">
              <Ticket aria-hidden className="mt-0.5 h-6 w-6 shrink-0 text-see" />
              <p className="text-lg">{e.gratis ? "Eintritt frei" : e.preisText}</p>
            </div>
          )}
        </div>

        {e.lat != null && e.lng != null && (
          <WetterKasten lat={e.lat} lng={e.lng} beginn={e.beginn} ende={e.ende} freiluft={e.freiluft} />
        )}

        {beschreibung && (
          <>
            <p className="mt-5 text-[1.1rem] leading-relaxed">{beschreibung.text}</p>
            {beschreibung.gekuerzt && (
              <p className="mt-2 text-[0.95rem] font-semibold text-see">Mehr Infos gibt es auf der Originalseite ↓</p>
            )}
          </>
        )}
        {sprache && (
          <p className="mt-3 flex items-center gap-2 text-[0.9rem] text-gedaempft">
            <Languages aria-hidden className="h-4 w-4" /> Aus dem {sprache}en übersetzt
          </p>
        )}

        <DetailAktionen event={e} />

        <p className="mt-6 text-[0.85rem] text-gedaempft">
          Alle Angaben ohne Gewähr – maßgeblich ist die Originalseite des Veranstalters.
        </p>
      </div>
    </main>
  );
}
