BEGIN;
ALTER TABLE findi.external_stores ADD COLUMN locations jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(locations)='array');
ALTER TABLE findi.external_parts ADD COLUMN listed_at timestamptz;
UPDATE findi.external_parts SET listed_at=updated_at;
ALTER TABLE findi.external_parts ALTER COLUMN listed_at SET DEFAULT now(), ALTER COLUMN listed_at SET NOT NULL;
CREATE FUNCTION findi.catalog_keys(value text) RETURNS text[] LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT ARRAY(SELECT DISTINCT regexp_replace(findi.auto_normalize(x),'[^a-z0-9]','','g')
 FROM regexp_split_to_table(value,'[,;|]') x WHERE trim(x)<>'')
$$;
CREATE INDEX external_models_search ON findi.external_parts USING gin(findi.catalog_keys(vehicle_model)) WHERE active AND NOT sold_out;
CREATE INDEX external_years_search ON findi.external_parts USING gin((details->'years')) WHERE active AND NOT sold_out;
CREATE INDEX external_date_search ON findi.external_parts(listed_at DESC,id) WHERE active AND NOT sold_out;
ALTER TABLE findi.auto_parts ADD COLUMN listed_at timestamptz;
UPDATE findi.auto_parts SET listed_at=updated_at;
ALTER TABLE findi.auto_parts ALTER COLUMN listed_at SET DEFAULT now(), ALTER COLUMN listed_at SET NOT NULL;
COMMIT;
