-- Eigene Erinnerungszeiten pro gemerkter Veranstaltung (Tage vorher, 0 = am Tag). NULL = Standard (Vortag + am Tag).
ALTER TABLE favoriten ADD COLUMN IF NOT EXISTS erinnerung_tage smallint[];
-- Erinnerungen können jetzt auch „tage_3“, „tage_7“ … heißen
ALTER TABLE erinnerungen DROP CONSTRAINT IF EXISTS erinnerungen_art_check;
ALTER TABLE erinnerungen ADD CONSTRAINT erinnerungen_art_check CHECK (art ~ '^(am_tag|vortag|tage_[0-9]+)$');
