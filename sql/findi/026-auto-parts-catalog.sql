BEGIN;
ALTER TABLE findi.stores DROP CONSTRAINT stores_business_type_check;
ALTER TABLE findi.stores ADD CONSTRAINT stores_business_type_check CHECK (business_type IN ('ferreteria','desarmaduria'));

CREATE TABLE findi.auto_donors (
  id uuid PRIMARY KEY,
  store_id text NOT NULL REFERENCES findi.stores(id) ON DELETE CASCADE,
  make text NOT NULL,
  model text NOT NULL,
  year smallint NOT NULL CHECK (year >= 1886),
  engine text NOT NULL DEFAULT '',
  internal_code text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1,
  UNIQUE (id, store_id)
);
CREATE INDEX auto_donors_store ON findi.auto_donors(store_id);

CREATE TABLE findi.auto_parts (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  donor_id uuid NOT NULL,
  name text NOT NULL,
  system text NOT NULL,
  part_number text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  price integer NOT NULL CHECK (price > 0),
  stock integer NOT NULL CHECK (stock >= 0),
  condition text NOT NULL CHECK (condition IN ('nuevo','usado','reacondicionado','para_reparar')),
  published boolean NOT NULL DEFAULT true,
  photo jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (donor_id, store_id) REFERENCES findi.auto_donors(id, store_id) ON DELETE CASCADE
);
CREATE INDEX auto_parts_donor ON findi.auto_parts(donor_id, store_id);
CREATE INDEX auto_parts_store ON findi.auto_parts(store_id);
CREATE INDEX auto_parts_public ON findi.auto_parts(updated_at DESC, id) WHERE published AND stock > 0;

ALTER TABLE findi.auto_donors ENABLE ROW LEVEL SECURITY;
ALTER TABLE findi.auto_parts ENABLE ROW LEVEL SECURITY;
CREATE POLICY trusted_backend ON findi.auto_donors TO findi_backend USING (true) WITH CHECK (true);
CREATE POLICY trusted_backend ON findi.auto_parts TO findi_backend USING (true) WITH CHECK (true);
REVOKE ALL ON findi.auto_donors, findi.auto_parts FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON findi.auto_donors, findi.auto_parts TO findi_backend;
COMMIT;
