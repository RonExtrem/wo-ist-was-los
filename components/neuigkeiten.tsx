// „Neu in der App“: Was sich geändert hat – erscheint nach einem Update einmal als Fenster (components/NeuInDerApp.tsx),
// mit „Zeig's mir“ für eine kleine Tour. Neueste Neuigkeit immer OBEN eintragen, jede ID nur einmal verwenden.
import type { ReactNode } from "react";
import type { TourSchritt } from "./tour-schritte";

export interface Neuigkeit {
  /** Eindeutig, z. B. Datum + Stichwort – danach merkt sich das Handy, was schon gezeigt wurde */
  id: string;
  /** Für die Anzeige, z. B. „7. Dezember“ */
  datum: string;
  titel: string;
  /** Ein, zwei kurze Sätze, was es Neues gibt */
  text: ReactNode;
  /** Kleine Tour zu dieser Neuigkeit (optional) */
  tour?: TourSchritt[];
}

export const NEUIGKEITEN: Neuigkeit[] = [
  {
    id: "2026-12-15-laeuft-laenger",
    datum: "15. Dezember",
    titel: "Läuft schon länger? Jetzt grün markiert",
    text: (
      <>
        Ausstellungen, Adventmärkte und alles, was über mehrere Tage geht, haben jetzt einen <strong>grünen Rand</strong>. Im Kalenderblatt
        steht <strong>„LÄUFT bis …“</strong> statt dem Starttag, darunter z. B. <strong>„Läuft seit 5. Nov · noch 18 Tage“</strong> – in der
        großen Ansicht, bei den Kacheln und in der Liste.
      </>
    ),
    tour: [
      {
        seite: "/",
        ziel: "[data-laeuft]",
        titel: "Grüner Rand = läuft schon länger",
        text: (
          <>
            Das geht über mehrere Tage – du musst also nicht am ersten Tag hin. Im Kalenderblatt steht dann <strong>„LÄUFT bis …“</strong>, also
            der letzte Tag.
          </>
        ),
      },
      {
        seite: "/",
        ziel: '[data-laeuft] [data-tour="laeuft-hinweis"]',
        titel: "Wie lange noch?",
        text: (
          <>
            Hier steht, <strong>seit wann</strong> es läuft und wie viele <strong>Tage noch</strong> bleiben – in der großen Ansicht, bei den
            Kacheln und in der Liste.
          </>
        ),
      },
    ],
  },
  {
    id: "2026-12-07-neu-seit-heute-nacht",
    datum: "7. Dezember",
    titel: "Neu seit heute Nacht",
    text: (
      <>
        Jede Nacht sammelt die App neue Veranstaltungen. Ganz oben auf der Startseite siehst du jetzt <strong>alles, was dazugekommen ist</strong> –
        auch wenn du die Mitteilung verpasst hast.
      </>
    ),
    tour: [
      {
        seite: "/",
        ziel: '[data-tour="neu"]',
        titel: "Neu seit heute Nacht",
        text: (
          <>
            Hier stehen alle Veranstaltungen in deinem Umkreis, die beim <strong>nächtlichen Sammeln</strong> dazugekommen sind – egal, wann sie
            stattfinden.
          </>
        ),
      },
      {
        seite: "/",
        ziel: '[data-tour="neu"] a[href^="/suchen"]',
        titel: "Alle Neuen auf einen Blick",
        text: (
          <>
            <strong>„Alle“</strong> zeigt die ganze Liste. Ein paar Tage nicht geschaut? Dort kannst du auf <strong>„Letzte 3 Tage“</strong> oder{" "}
            <strong>„Letzte Woche“</strong> umschalten.
          </>
        ),
      },
      {
        seite: "/suchen",
        ziel: '[data-tour="such-karte"]',
        titel: "Auch in der Suche",
        text: (
          <>
            Unter <strong>„Deine Suche“</strong> gibt es jetzt den Schalter <strong>„Nur neu dazugekommene“</strong> – zusammen mit Ort, Thema und
            Zeitraum.
          </>
        ),
      },
    ],
  },
];
