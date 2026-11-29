// Pünktlicher Nacht-Start für den Sammler: GitHub startet seine eigenen Zeitpläne oft Stunden zu spät
// (28.11.2026: 2:23 Uhr geplant, 10 Uhr gestartet). Vercel ruft diese Adresse nachts auf (siehe vercel.json),
// wir sagen GitHub „jetzt sammeln“. Läuft schon/wurde heute schon gesammelt, überspringt sich der Lauf selbst.
// Zweimal pro Nacht (ca. 2 und 6 Uhr): der zweite holt einen abgebrochenen Nachtlauf nach.
const REPO = "RonExtrem/wo-ist-was-los";
const ABLAUF = "events-sammeln.yml";

export async function GET(req: Request) {
  const geheim = process.env.CRON_SECRET;
  if (!geheim || req.headers.get("authorization") !== `Bearer ${geheim}`) {
    return new Response("Nicht erlaubt", { status: 401 });
  }
  const schluessel = process.env.GITHUB_SAMMLER_TOKEN;
  if (!schluessel) {
    console.error("Sammler-Start: GITHUB_SAMMLER_TOKEN fehlt");
    return Response.json({ gestartet: false, grund: "Schlüssel fehlt" }, { status: 500 });
  }
  const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${ABLAUF}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${schluessel}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "wo-is-wos-los",
    },
    body: JSON.stringify({ ref: "main", inputs: { nur_falls_noetig: true } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    console.error("Sammler-Start fehlgeschlagen", res.status, text);
    return Response.json({ gestartet: false, status: res.status }, { status: 502 });
  }
  console.log("Sammler-Start an GitHub geschickt");
  return Response.json({ gestartet: true });
}
