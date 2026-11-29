-- Seiten von Sitemap-Quellen (Tourismus-Kalender), die zuletzt KEINEN brauchbaren Termin hatten
-- (vorbei, Dauerangebot, Kurs …). Werden ein paar Wochen nicht neu abgerufen, damit der Nachtlauf kurz bleibt.
CREATE TABLE IF NOT EXISTS seiten_geprueft (
  quelle_id text NOT NULL,
  url       text NOT NULL,
  geprueft  timestamptz NOT NULL DEFAULT now(),
  grund     text,
  PRIMARY KEY (quelle_id, url)
);
