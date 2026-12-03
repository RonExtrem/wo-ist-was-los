// Welche Version läuft gerade auf dem Server? Die App vergleicht das mit ihrer eigenen und meldet „Neue Version“.
export function GET() {
  return Response.json(
    { version: process.env.APP_VERSION ?? "entwicklung" },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
