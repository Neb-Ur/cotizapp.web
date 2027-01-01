BEGIN;
ALTER TABLE findi.external_stores ADD COLUMN sync_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN sitemap text, ADD COLUMN scanned_at timestamptz, ADD COLUMN cursor_no int NOT NULL DEFAULT 0,
 ADD COLUMN retry_after timestamptz;
ALTER TABLE findi.external_parts ADD COLUMN checked_at timestamptz,
 ADD COLUMN attempted_at timestamptz, ADD COLUMN review text, ADD COLUMN sold_out boolean NOT NULL DEFAULT false;
CREATE TABLE findi.catalog_queue(
 url text PRIMARY KEY,store_id uuid NOT NULL REFERENCES findi.external_stores(id),
 due timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 0
);
CREATE INDEX catalog_queue_due ON findi.catalog_queue(due);
CREATE TABLE findi.catalog_runs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), started timestamptz NOT NULL DEFAULT now(),
 duration_ms int, attempts int NOT NULL DEFAULT 0, report jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE findi.catalog_prices(
 part_id uuid NOT NULL REFERENCES findi.external_parts(id),changed_at timestamptz NOT NULL DEFAULT now(),
 old_price int, new_price int, PRIMARY KEY(part_id,changed_at)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['catalog_queue','catalog_runs','catalog_prices'] LOOP
  EXECUTE format('REVOKE ALL ON findi.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON findi.%I TO findi_backend',t);
  EXECUTE format('ALTER TABLE findi.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY trusted_backend ON findi.%I TO findi_backend USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
COMMIT;
