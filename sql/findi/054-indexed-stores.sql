BEGIN;
-- Keep legacy files private. Indexed listings use factual fields only.
UPDATE findi.external_stores SET photos_enabled=false WHERE photos_enabled;
ALTER TABLE findi.external_stores ADD CONSTRAINT indexed_without_photos CHECK (NOT photos_enabled);
COMMIT;
