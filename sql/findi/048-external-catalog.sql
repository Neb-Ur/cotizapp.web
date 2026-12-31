BEGIN;
CREATE TABLE findi.external_stores (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL,
 origin text NOT NULL UNIQUE,
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE findi.external_parts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES findi.external_stores(id),
 url text NOT NULL UNIQUE,
 name text NOT NULL,
 price integer CHECK(price > 0),
 condition text NOT NULL,
 part_number text NOT NULL,
 vehicle_make text NOT NULL,
 vehicle_model text NOT NULL,
 vehicle_year integer,
 details jsonb NOT NULL,
 active boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX external_store_inventory ON findi.external_parts(store_id,updated_at DESC);
REVOKE ALL ON findi.external_stores, findi.external_parts FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON findi.external_stores, findi.external_parts TO findi_backend;
ALTER TABLE findi.external_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE findi.external_parts ENABLE ROW LEVEL SECURITY;
CREATE POLICY trusted_backend ON findi.external_stores TO findi_backend USING(true) WITH CHECK(true);
CREATE POLICY trusted_backend ON findi.external_parts TO findi_backend USING(true) WITH CHECK(true);
COMMIT;
