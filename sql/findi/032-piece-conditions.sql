-- Simple free-text listings now support the new and still-in-dismantling cases.
BEGIN;
ALTER TABLE findi.auto_parts DROP CONSTRAINT auto_parts_condition_check;
ALTER TABLE findi.auto_parts ADD CONSTRAINT auto_parts_condition_check
 CHECK(condition IN ('nuevo','buen_estado','con_detalles','en_desarme','para_reparar'));
COMMIT;
