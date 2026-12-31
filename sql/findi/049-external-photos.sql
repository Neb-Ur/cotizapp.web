BEGIN;
CREATE TABLE findi.external_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_id uuid NOT NULL REFERENCES findi.external_parts(id) ON DELETE CASCADE,
  source_url text NOT NULL,
  content bytea NOT NULL,
  thumbnail bytea NOT NULL,
  UNIQUE(part_id,source_url)
);
REVOKE ALL ON findi.external_photos FROM PUBLIC;
GRANT SELECT,INSERT,DELETE ON findi.external_photos TO findi_backend;
ALTER TABLE findi.external_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY trusted_backend ON findi.external_photos TO findi_backend USING(true) WITH CHECK(true);
COMMIT;
