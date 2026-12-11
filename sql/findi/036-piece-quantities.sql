BEGIN;
-- Preserve current quantities and availability while allowing identical units.
ALTER TABLE findi.auto_parts DROP CONSTRAINT auto_parts_single_piece;
ALTER TABLE findi.auto_parts ADD CONSTRAINT auto_parts_quantity_check
  CHECK ((availability='disponible' AND stock BETWEEN 1 AND 99999)
      OR (availability='vendida' AND stock=0));
COMMIT;
