import { Pool } from "@neondatabase/serverless";

let pool: Pool | null = null;

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fehler, nach denen es sich lohnt, kurz zu warten und es nochmal zu versuchen
 *  (Neon schläft nach ein paar Minuten ohne Abfrage ein und braucht manchmal länger zum Aufwachen). */
function voruebergehend(err: unknown): boolean {
  return /taking longer than expected to become active|Connection terminated|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|WebSocket|socket hang up|Couldn't connect to compute node/i.test(
    String((err as Error)?.message ?? err)
  );
}

export function db(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL fehlt (lokal: node --env-file=.env.local …)");
    const p = new Pool({ connectionString: url, max: 3 });
    // Ohne diesen Zuhörer beendet ein Fehler einer gerade unbenutzten Verbindung das ganze Programm
    p.on("error", (err) => console.warn(`  Datenbank-Verbindung unterbrochen (wird neu aufgebaut): ${err.message}`));
    // Abfragen bei vorübergehenden Verbindungsfehlern bis zu 4-mal versuchen (Pausen 5, 10, 15 s)
    const roh = p.query.bind(p) as (...a: unknown[]) => Promise<unknown>;
    p.query = (async (...args: unknown[]) => {
      for (let versuch = 1; ; versuch++) {
        try {
          return await roh(...args);
        } catch (err) {
          if (versuch >= 4 || !voruebergehend(err)) throw err;
          console.warn(`  Datenbank antwortet nicht (${(err as Error).message}) – neuer Versuch in ${5 * versuch} s`);
          await warte(5000 * versuch);
        }
      }
    }) as typeof p.query;
    pool = p;
  }
  return pool;
}

export async function dbSchliessen(): Promise<void> {
  if (pool) await pool.end();
  pool = null;
}
