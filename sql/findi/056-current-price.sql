BEGIN;
-- The current price, its source and freshness remain on external_parts.
DROP TRIGGER manual_price_evidence ON findi.external_parts;
DROP FUNCTION findi.record_index_price();
DROP TABLE findi.catalog_prices;
COMMIT;
