BEGIN;
ALTER TABLE findi.external_stores
 ADD COLUMN terms_url text,
 ADD COLUMN robots_rules text,
 ADD COLUMN next_read_at timestamptz,
 ALTER COLUMN active SET DEFAULT false;
UPDATE findi.external_stores SET active=false,sync_enabled=false,rights_status='pending'
 WHERE excluded_at IS NULL AND rights_status<>'rejected';
UPDATE findi.external_stores SET sync_enabled=false WHERE sync_enabled;
ALTER TABLE findi.external_stores ADD CONSTRAINT reviewed_before_listing CHECK (
 NOT active OR (rights_status='authorized' AND terms_url IS NOT NULL AND reviewed_at IS NOT NULL AND robots_rules IS NOT NULL)
);
CREATE TABLE findi.index_reviews(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 store_id uuid NOT NULL REFERENCES findi.external_stores(id),
 reviewed_at timestamptz NOT NULL DEFAULT now(), reviewer text NOT NULL,
 decision text NOT NULL, terms_url text, note text NOT NULL, robots_hash text
);
CREATE INDEX index_reviews_store ON findi.index_reviews(store_id,reviewed_at DESC);
ALTER TABLE findi.index_reviews ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON findi.index_reviews TO findi_backend;
CREATE POLICY reviewed_backend ON findi.index_reviews TO findi_backend USING(true) WITH CHECK(true);
ALTER TABLE findi.catalog_prices ADD COLUMN source_url text, ADD COLUMN recorded_by text;
-- Preserve the last known value with its original timestamp, never as a new verification.
INSERT INTO findi.catalog_prices(part_id,changed_at,new_price,source_url)
SELECT p.id,coalesce(p.checked_at,p.updated_at),p.price,p.url
FROM findi.external_parts p WHERE p.price IS NOT NULL
AND NOT EXISTS(SELECT 1 FROM findi.catalog_prices h WHERE h.part_id=p.id AND h.changed_at>=coalesce(p.checked_at,p.updated_at))
ON CONFLICT DO NOTHING;
CREATE FUNCTION findi.record_index_price() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO findi.catalog_prices(part_id,changed_at,old_price,new_price,source_url,recorded_by)
 VALUES (NEW.id,clock_timestamp(),OLD.price,NEW.price,NEW.url,current_setting('trovio.reviewer',true));
 RETURN NEW;
END $$;
CREATE TRIGGER manual_price_evidence AFTER INSERT OR UPDATE OF price ON findi.external_parts
 FOR EACH ROW WHEN (nullif(current_setting('trovio.reviewer',true),'') IS NOT NULL)
 EXECUTE FUNCTION findi.record_index_price();
COMMIT;
