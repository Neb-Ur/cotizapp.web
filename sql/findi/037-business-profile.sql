BEGIN;
-- A saved phone change now takes effect without an administrative approval.
-- Do not invent a number when an old record has an invalid or empty value.
UPDATE findi.stores
SET public_phone = CASE
      WHEN auto_private->>'pendingPhone' ~ '^[0-9]{8,15}$'
      THEN auto_private->>'pendingPhone' ELSE public_phone END,
    auto_private = auto_private - 'pendingPhone',
    auto_profile = auto_profile - ARRAY['hours','pickup','brands'],
    auto_revision = auto_revision + 1
WHERE business_type IN ('desarmaduria','repuestera')
  AND (auto_private ? 'pendingPhone' OR auto_profile ?| ARRAY['hours','pickup','brands']);
COMMIT;
