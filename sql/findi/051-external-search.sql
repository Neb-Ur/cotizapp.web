BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
ALTER TABLE findi.external_parts
 ADD COLUMN seller_sku text,
 ADD COLUMN search_text text GENERATED ALWAYS AS (
 replace(findi.auto_normalize(name||' '||part_number||' '||coalesce(details->>'description','')||' '||
 vehicle_make||' '||vehicle_model||' '||coalesce(vehicle_year::text,'')||' '||coalesce(seller_sku,'')),'farol','foco')) STORED;
CREATE UNIQUE INDEX external_seller_sku ON findi.external_parts(store_id,lower(seller_sku)) WHERE seller_sku IS NOT NULL;
CREATE INDEX external_search ON findi.external_parts USING gin(search_text gin_trgm_ops) WHERE active AND NOT sold_out;
CREATE INDEX external_reference ON findi.external_parts(lower(regexp_replace(part_number,'[^a-zA-Z0-9]','','g'))) WHERE active AND NOT sold_out;
CREATE INDEX external_price_order ON findi.external_parts(price,id) WHERE active AND NOT sold_out;
CREATE INDEX external_vehicle_filter ON findi.external_parts(findi.auto_normalize(vehicle_make),findi.auto_normalize(vehicle_model),vehicle_year) WHERE active AND NOT sold_out;
COMMIT;
