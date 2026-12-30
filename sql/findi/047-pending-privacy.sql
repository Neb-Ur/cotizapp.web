BEGIN;
-- Honor withdrawals that the previous profile editor deferred until approval.
-- Never grant new permissions or modify private identity data here.
UPDATE findi.stores
SET auto_profile = auto_profile
    || CASE WHEN auto_private #> '{pendingIdentity,publishLocation}' = 'false'::jsonb
            THEN '{"address":"","location":null}'::jsonb ELSE '{}'::jsonb END
    || CASE WHEN auto_private #> '{pendingIdentity,whatsapp}' = 'false'::jsonb
            THEN '{"whatsapp":false}'::jsonb ELSE '{}'::jsonb END,
    auto_revision = auto_revision + 1
WHERE (auto_private #> '{pendingIdentity,publishLocation}' = 'false'::jsonb
       AND (coalesce(auto_profile->>'address','') <> '' OR auto_profile->>'location' IS NOT NULL))
   OR (auto_private #> '{pendingIdentity,whatsapp}' = 'false'::jsonb
       AND auto_profile->>'whatsapp' = 'true');
COMMIT;
