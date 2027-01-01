BEGIN;
ALTER TABLE findi.external_stores
 ADD COLUMN rights_status text NOT NULL DEFAULT 'pending' CHECK (rights_status IN ('pending','authorized','rejected')),
 ADD COLUMN authorization_note text NOT NULL DEFAULT '',
 ADD COLUMN reviewed_at timestamptz,
 ADD COLUMN photos_enabled boolean NOT NULL DEFAULT true,
 ADD COLUMN excluded_at timestamptz,
 ADD COLUMN exclusion_reason text NOT NULL DEFAULT '',
 ADD COLUMN domain_key text GENERATED ALWAYS AS (regexp_replace(lower(origin),'^https://(www[.])?','')) STORED,
 ADD CONSTRAINT store_permission CHECK (
   (rights_status <> 'authorized' OR length(trim(authorization_note))>0)
   AND ((rights_status <> 'rejected' AND excluded_at IS NULL) OR (NOT active AND NOT sync_enabled AND NOT photos_enabled))
 );
-- Retain existing QA settings. New stores start without third-party media.
ALTER TABLE findi.external_stores ALTER COLUMN photos_enabled SET DEFAULT false;
CREATE UNIQUE INDEX store_domain_unique ON findi.external_stores(domain_key);
CREATE FUNCTION findi.keep_store_excluded() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.excluded_at IS NOT NULL THEN
   RAISE EXCEPTION 'STORE_PERMANENTLY_EXCLUDED';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER store_exclusion_lock BEFORE UPDATE OR DELETE ON findi.external_stores
 FOR EACH ROW EXECUTE FUNCTION findi.keep_store_excluded();
COMMIT;
