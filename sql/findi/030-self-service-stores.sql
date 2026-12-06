BEGIN;
ALTER TABLE findi.stores ADD COLUMN auto_responsible_name text;
ALTER TABLE findi.stores ADD COLUMN auto_responsible_rut text;
ALTER TABLE findi.stores ADD COLUMN auto_email_verified_at timestamptz;
ALTER TABLE findi.stores ADD COLUMN auto_registration_method text NOT NULL DEFAULT 'legacy' CHECK(auto_registration_method IN ('legacy','self_service'));
UPDATE findi.stores SET auto_email_verified_at=auto_verified_at WHERE auto_verified_at IS NOT NULL;
CREATE UNIQUE INDEX auto_responsible_rut_unique ON findi.stores(auto_responsible_rut) WHERE business_type IN ('desarmaduria','repuestera') AND auto_responsible_rut IS NOT NULL;
COMMENT ON COLUMN findi.stores.auto_responsible_rut IS 'Private personal RUT of the store representative; never in public projections.';
COMMIT;
