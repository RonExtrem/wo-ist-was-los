/**
 * Kurzbeschreibungen sind auf ~300 Zeichen gekürzt (wir speichern absichtlich nur einen kurzen Auszug, der Rest steht
 * auf der Originalseite) – dadurch hört der Text oft mitten im Satz auf. Hier wird er sauber beendet:
 * am letzten vollständigen Satz, sonst am letzten ganzen Wort mit „…“.
 * `gekuerzt` = true → darunter auf die Originalseite hinweisen.
 */
export function beschreibungSauber(text: string): { text: string; gekuerzt: boolean } {
  const t = text.replace(/\s+/g, " ").trim();
  // Endet schon mit einem Satzzeichen (auch mit Anführungszeichen/Klammer dahinter) → passt
  if (/[.!?…]["“”»)]?$/.test(t)) return { text: t, gekuerzt: false };
  // Kurze Texte ohne Punkt („Konzert mit der Stadtkapelle“) sind meist vollständig
  if (t.length < 150) return { text: t, gekuerzt: false };

  const satzEnde = Math.max(...[". ", "! ", "? ", ".“ ", ".\" "].map((z) => t.lastIndexOf(z)));
  if (satzEnde >= t.length * 0.4) return { text: t.slice(0, satzEnde + 1).trim(), gekuerzt: true };
  const wortEnde = t.lastIndexOf(" ");
  const kurz = (wortEnde > 0 ? t.slice(0, wortEnde) : t).replace(/[\s,;:–-]+$/, "");
  return { text: `${kurz} …`, gekuerzt: true };
}
