// Kurse, Beratung, Selbsthilfe, Vereinssitzungen … – sucht Papa nicht (er will Feste, Märkte, Konzerte).
// Seniorentreffs, Spielenachmittage, Reparaturcafés bleiben absichtlich drin.
const NICHT_SAMMELN =
  /\b(yoga|pilates|selbsthilfe|sprechstunde|sprechtag|meditation|therapie|seminar(?!r)|workshop|webinar|schnupper|kurs(?!saal|aal)|lehrgang|coaching|achtsamkeit|rückbildung|schwangeren|babymassage|stillgruppe|sprachcaf|englisch für|deutsch für|deutschkurs|nachhilfe|infoabend|informationsabend|elternabend|jahreshauptversammlung|generalversammlung|anonyme alkoholiker|sachkundenachweis|offenen praxis|trauergruppe|online-vortrag)\w*|beratung|coaching|\p{L}+kurse?\b|\p{L}+seminare?\b/iu;
// „…therapie“ mitten im Wort absichtlich NICHT: „Weihnachts-Schlagertherapie“ ist eine Schlager-Show

/**
 * true = Titel klingt nach Kurs/Beratung/Sitzung → nicht sammeln.
 * Auch mitten im Wort: Berufsberatung, Lerncoaching, Yogakurs, Nähkurse, Tagesseminar
 * (aber nicht „Exkursion“ oder „Kursaal“ – dort geht das Wort nach „kurs“ weiter).
 */
export function nichtSammeln(titel: string): boolean {
  return NICHT_SAMMELN.test(titel);
}
