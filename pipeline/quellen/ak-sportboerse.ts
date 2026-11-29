// AK-Sportbörsen der Arbeiterkammer Kärnten (Wintersport im Herbst, Fahrräder im Frühling) in Klagenfurt, Villach,
// Spittal, Wolfsberg … Die Seite zeigt immer nur die gerade anstehenden Börsen – darum darf sie auch leer sein.
// robots.txt erlaubt alles. Aufbau: pro Börse ein Kärtchen mit Titel, Ort, Datum ohne Jahr und Öffnungszeiten.
import * as cheerio from "cheerio";
import type { Quelle, RohEvent } from "../typen.ts";
import { wienZeit } from "../lib/zeit.ts";

const URL_TERMINE = "https://sportboerse.akktn.at/sport/markets";
const ID = "ak-sportboerse";

/** „Fr. 27.11.“ ohne Jahr → das passende Jahr (eine Börse liegt nie mehr als ein paar Monate zurück). */
function jahrFuer(monat: number, jetzt = new Date()): number {
  const j = jetzt.getFullYear();
  return monat < jetzt.getMonth() + 1 - 3 ? j + 1 : j;
}

export const akSportboerse: Quelle = {
  id: ID,
  name: "AK-Sportbörsen Kärnten",
  url: URL_TERMINE,
  art: "html",
  land: "AT",
  horizontTage: 120,
  leerOk: true,
  async holen(k) {
    const $ = cheerio.load(await k.holeText(URL_TERMINE));
    const events: RohEvent[] = [];
    const hinweise: string[] = [];

    $(".img-thumbnail-variant-4").each((_, el) => {
      const karte = $(el);
      const art = karte.find(".caption-sub-header").first().text().trim(); // „AK-Wintersportbörse“
      const stadt = karte.find("a.caption-abs").first().clone().children().remove().end().text().trim(); // „Klagenfurt“
      const datumText = karte.find(".caption-top-left").first().text().replace(/\s+/g, " ").trim(); // „Fr. 27.11. So. 29.11.“
      const tage = [...datumText.matchAll(/(\d{1,2})\.(\d{1,2})\./g)].map((m) => ({ tag: Number(m[1]), monat: Number(m[2]) }));
      if (!art || !tage.length) {
        if (art || datumText) hinweise.push(`Börse unlesbar: „${art} ${stadt}“ „${datumText}“`);
        return;
      }

      // Öffnungszeiten der Tage („09:00 - 18:00“) und der Ort („Messehalle 1 / Messegelände / 9020 Klagenfurt“)
      const zeiten: { von: string; bis: string }[] = [];
      let ortZeilen: string[] = [];
      karte.find(".box-inner").each((_, b) => {
        const links = $(b).find(".box__left").text().replace(/\s+/g, " ").trim();
        const rechts = $(b).find(".box__right");
        const z = rechts.text().match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
        if (/^ort$/i.test(links)) {
          const html = rechts.find("span").last().html() ?? "";
          ortZeilen = html
            .split(/<br\s*\/?>/i)
            .map((t) => cheerio.load(t).text().replace(/\s+/g, " ").trim())
            .filter(Boolean);
        } else if (z && /tag$/i.test(links)) zeiten.push({ von: z[1], bis: z[2] });
      });

      const erster = tage[0];
      const letzter = tage[tage.length - 1];
      const jahrA = jahrFuer(erster.monat);
      const jahrE = letzter.monat < erster.monat ? jahrA + 1 : jahrA;
      const [vh, vm] = (zeiten[0]?.von ?? "00:00").split(":").map(Number);
      const [bh, bm] = (zeiten[zeiten.length - 1]?.bis ?? "23:59").split(":").map(Number);
      const plzOrt = ortZeilen.find((z) => /^\d{4}\s/.test(z));

      const titel = `${art} ${stadt}`.trim();
      const winter = /winter/i.test(art);
      events.push({
        quelleId: ID,
        url: URL_TERMINE,
        urlIstDetail: false,
        titel,
        beschreibung: `${winter ? "Gebrauchte Ski, Snowboards, Schuhe und Wintersportsachen" : "Gebrauchte Fahrräder und Sportsachen"} günstig kaufen und verkaufen – Tauschbörse der Arbeiterkammer. ${
          /freitag/i.test(karte.text()) && /ausschließlich am freitag/i.test(karte.text()) ? "Abgabe nur am Freitag, Einkauf Samstag und Sonntag." : ""
        }`.trim(),
        beginn: wienZeit(jahrA, erster.monat, erster.tag, zeiten.length ? vh : 0, zeiten.length ? vm : 0),
        ende: wienZeit(jahrE, letzter.monat, letzter.tag, zeiten.length ? bh : 23, zeiten.length ? bm : 59),
        ganztaegig: !zeiten.length,
        ortName: [ortZeilen[0], stadt].filter(Boolean).join(", ") || stadt,
        adresse: [...ortZeilen.slice(1), "Österreich"].join(", ") || `${plzOrt ?? stadt}, Österreich`,
        land: "AT",
        region: "Kärnten",
        erlaubteRegionen: ["Kärnten"],
        kategorien: ["messen-maerkte", "sport"],
        gratis: true,
        freiluft: false,
        sicherheit: "sicher",
      });
    });

    k.log(`  AK-Sportbörsen: ${events.length} Börse(n) angekündigt`);
    return { events, hinweise };
  },
};
