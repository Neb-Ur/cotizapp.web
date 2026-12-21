BEGIN;
ALTER TABLE findi.stores DROP CONSTRAINT stores_business_type_check;
ALTER TABLE findi.stores ADD CONSTRAINT stores_business_type_check CHECK(business_type IN ('ferreteria','desarmaduria','repuestera','otros'));
CREATE UNIQUE INDEX verification_owner ON findi.stores(owner_id) WHERE business_type<>'ferreteria';
CREATE UNIQUE INDEX verification_rut ON findi.stores(auto_responsible_rut) WHERE business_type<>'ferreteria';
CREATE UNIQUE INDEX verification_tax ON findi.stores(lower(tax_id)) WHERE business_type<>'ferreteria';
CREATE TRIGGER resolve_other_region BEFORE INSERT OR UPDATE OF commune,region ON findi.stores
 FOR EACH ROW WHEN (NEW.business_type='otros') EXECUTE FUNCTION findi.resolve_auto_region();
CREATE OR REPLACE FUNCTION findi.sync_primary_branch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.business_type IN ('repuestera','desarmaduria','otros') THEN
 INSERT INTO findi.auto_branches(store_id,name,slug,address,commune,city,phone,whatsapp,whatsapp_enabled,is_primary)
 VALUES(NEW.id,NEW.business_name,'principal',coalesce(NEW.auto_profile->>'address',''),coalesce(NEW.commune,''),coalesce(NEW.city,''),NEW.public_phone,
 CASE WHEN NEW.auto_profile->>'whatsapp'='true' THEN NEW.public_phone END,coalesce(NEW.auto_profile->>'whatsapp'='true',false),true)
 ON CONFLICT(store_id) WHERE is_primary DO UPDATE SET
 name=excluded.name,address=excluded.address,commune=excluded.commune,city=excluded.city,phone=excluded.phone,
 whatsapp=excluded.whatsapp,whatsapp_enabled=excluded.whatsapp_enabled,updated_at=now(),revision=findi.auto_branches.revision+1
 WHERE findi.auto_branches.slug='principal' AND (TG_OP='INSERT' OR OLD.auto_private->'subscription'->>'planId' IS DISTINCT FROM 'business');
 END IF;
 RETURN NEW;
END $$;
CREATE TABLE findi.store_reviews(
 id uuid PRIMARY KEY, store_id text NOT NULL REFERENCES findi.stores(id),
 method text NOT NULL CHECK(method IN ('video','videollamada','visita')),
 code_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), submitted_at timestamptz,
 received_at timestamptz, reviewed_at timestamptz, reviewed_by text, used_at timestamptz,
 status text NOT NULL CHECK(status IN ('esperando','avisado','revision','verificado','corregir','rechazado','expirado','invalidado')),
 checklist jsonb, notes text, reason text, received_by text, sender_checked boolean
);
CREATE UNIQUE INDEX one_open_review ON findi.store_reviews(store_id) WHERE status IN ('esperando','avisado','revision');
CREATE INDEX review_history ON findi.store_reviews(store_id,created_at DESC);
CREATE TABLE findi.review_key(id boolean PRIMARY KEY CHECK(id),secret text NOT NULL);
CREATE TABLE findi.store_images(
 id uuid PRIMARY KEY,owner_id text NOT NULL REFERENCES findi.users(id),store_id text REFERENCES findi.stores(id),
 kind text NOT NULL CHECK(kind IN ('logo','fachada','interior','portada','adicional','avatar')),
 image bytea NOT NULL, thumb bytea NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX store_image_role ON findi.store_images(owner_id,kind) WHERE kind<>'adicional';
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['store_reviews','review_key','store_images'] LOOP
   EXECUTE format('REVOKE ALL ON findi.%I FROM PUBLIC',t);
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON findi.%I TO findi_backend',t);
   EXECUTE format('ALTER TABLE findi.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('CREATE POLICY trusted_backend ON findi.%I TO findi_backend USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
COMMIT;
