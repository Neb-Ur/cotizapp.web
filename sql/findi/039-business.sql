BEGIN;
CREATE TABLE findi.auto_branches(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id text NOT NULL REFERENCES findi.stores ON DELETE CASCADE,
 name text NOT NULL, slug text NOT NULL, address text NOT NULL DEFAULT '', commune text NOT NULL, city text NOT NULL DEFAULT '',
 phone text, whatsapp text, whatsapp_enabled boolean NOT NULL DEFAULT false, hours text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived')),
 suspended boolean NOT NULL DEFAULT false, is_primary boolean NOT NULL DEFAULT false CHECK(NOT is_primary OR status='active'),
 revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,id), UNIQUE(store_id,slug)
);
CREATE UNIQUE INDEX auto_one_primary ON findi.auto_branches(store_id) WHERE is_primary;
CREATE TABLE findi.auto_branch_members(
 store_id text NOT NULL,branch_id uuid NOT NULL,user_id text REFERENCES findi.users ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('encargado','vendedor','analista')), granted_by text REFERENCES findi.users ON DELETE SET NULL,
 accepted_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz, PRIMARY KEY(branch_id,user_id),
 FOREIGN KEY(store_id,branch_id) REFERENCES findi.auto_branches(store_id,id) ON DELETE CASCADE
);
CREATE INDEX auto_members_user ON findi.auto_branch_members(user_id,revoked_at);
CREATE TABLE findi.auto_branch_invites(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id text NOT NULL REFERENCES findi.stores ON DELETE CASCADE,
 email text NOT NULL CHECK(email=lower(trim(email))),token_hash text NOT NULL UNIQUE, issuer text REFERENCES findi.users ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '48 hours',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','revoked')), UNIQUE(store_id,id)
);
CREATE UNIQUE INDEX auto_pending_invite ON findi.auto_branch_invites(store_id,email) WHERE status='pending';
CREATE TABLE findi.auto_invite_roles(
 store_id text NOT NULL,invite_id uuid,branch_id uuid,role text NOT NULL CHECK(role IN ('encargado','vendedor','analista')),
 PRIMARY KEY(invite_id,branch_id), FOREIGN KEY(store_id,invite_id) REFERENCES findi.auto_branch_invites(store_id,id) ON DELETE CASCADE,
 FOREIGN KEY(store_id,branch_id) REFERENCES findi.auto_branches(store_id,id) ON DELETE CASCADE
);
ALTER TABLE findi.auto_parts ADD UNIQUE(store_id,id), ADD COLUMN origin_branch uuid,
 ADD COLUMN globally_blocked boolean NOT NULL DEFAULT false,
 ADD FOREIGN KEY(store_id,origin_branch) REFERENCES findi.auto_branches(store_id,id);
CREATE TABLE findi.auto_part_offers(
 store_id text NOT NULL,part_id uuid,branch_id uuid,price_mode text NOT NULL DEFAULT 'inherit' CHECK(price_mode IN ('inherit','fixed','quote')),
 price_override_clp integer, CHECK(CASE WHEN price_mode='fixed' THEN price_override_clp IS NOT NULL AND price_override_clp>0 ELSE price_override_clp IS NULL END),
 stock integer NOT NULL,availability text NOT NULL,CHECK((availability='disponible' AND stock BETWEEN 1 AND 99999) OR (availability='vendida' AND stock=0)),
 state text NOT NULL CHECK(state IN ('borrador','publicado','pausado','archivado')),confirmed_at timestamptz NOT NULL,
 revision integer NOT NULL DEFAULT 1, updated_by text REFERENCES findi.users ON DELETE SET NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(part_id,branch_id),FOREIGN KEY(store_id,part_id) REFERENCES findi.auto_parts(store_id,id) ON DELETE CASCADE,
 FOREIGN KEY(store_id,branch_id) REFERENCES findi.auto_branches(store_id,id) ON DELETE CASCADE
);
CREATE INDEX auto_branch_stock ON findi.auto_part_offers(store_id,branch_id,state);
CREATE TABLE findi.auto_movements(
 store_id text NOT NULL, part_id uuid NOT NULL,branch_id uuid NOT NULL, request_id uuid NOT NULL,
 actor text REFERENCES findi.users ON DELETE SET NULL,reason text NOT NULL,delta integer NOT NULL, balance integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(part_id,branch_id,request_id),
 FOREIGN KEY(store_id,branch_id) REFERENCES findi.auto_branches(store_id,id) ON DELETE CASCADE
);
CREATE TABLE findi.auto_branch_daily(
 day date NOT NULL,store_id text NOT NULL REFERENCES findi.stores ON DELETE CASCADE,branch_id uuid,part_id uuid NOT NULL,
 views integer NOT NULL,calls integer NOT NULL,whatsapp integer NOT NULL,
 UNIQUE NULLS NOT DISTINCT(store_id,branch_id,day,part_id),
 FOREIGN KEY(store_id,branch_id) REFERENCES findi.auto_branches(store_id,id) ON DELETE CASCADE
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['auto_branches','auto_branch_members','auto_branch_invites','auto_invite_roles','auto_part_offers','auto_movements','auto_branch_daily'] LOOP
 EXECUTE format('REVOKE ALL ON findi.%I FROM PUBLIC',t);
 EXECUTE format('ALTER TABLE findi.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON findi.%I TO findi_backend',t);
 EXECUTE format('CREATE POLICY trusted_backend ON findi.%I TO findi_backend USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
CREATE FUNCTION findi.sync_primary_branch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.business_type IN ('repuestera','desarmaduria') THEN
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
CREATE TRIGGER sync_primary_branch AFTER INSERT OR UPDATE OF business_type,business_name,commune,city,public_phone,auto_profile ON findi.stores
 FOR EACH ROW EXECUTE FUNCTION findi.sync_primary_branch();
INSERT INTO findi.auto_branches(store_id,name,slug,address,commune,city,phone,whatsapp,whatsapp_enabled,is_primary)
 SELECT id,business_name,'principal',coalesce(auto_profile->>'address',''),coalesce(commune,''),coalesce(city,''),public_phone,
 CASE WHEN auto_profile->>'whatsapp'='true' THEN public_phone END,coalesce(auto_profile->>'whatsapp'='true',false),true
 FROM findi.stores WHERE business_type IN ('repuestera','desarmaduria') ON CONFLICT DO NOTHING;
CREATE FUNCTION findi.sync_primary_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO findi.auto_part_offers(store_id,part_id,branch_id,stock,availability,state,confirmed_at)
 SELECT NEW.store_id,NEW.id,b.id,NEW.stock,NEW.availability,NEW.state,NEW.confirmed_at FROM findi.auto_branches b WHERE b.store_id=NEW.store_id AND b.is_primary
 ON CONFLICT(part_id,branch_id) DO UPDATE SET stock=excluded.stock,state=excluded.state,availability=excluded.availability,
 confirmed_at=excluded.confirmed_at,revision=findi.auto_part_offers.revision+1,updated_at=now()
 WHERE (auto_part_offers.stock,auto_part_offers.state,auto_part_offers.availability,auto_part_offers.confirmed_at)
 IS DISTINCT FROM (excluded.stock,excluded.state,excluded.availability,excluded.confirmed_at);
 RETURN NEW;
END $$;
CREATE TRIGGER sync_primary_offer AFTER INSERT OR UPDATE OF stock,state,availability,confirmed_at ON findi.auto_parts
 FOR EACH ROW EXECUTE FUNCTION findi.sync_primary_offer();
DO $$ DECLARE last_id uuid; BEGIN
 LOOP
 WITH batch AS (SELECT * FROM findi.auto_parts WHERE last_id IS NULL OR id>last_id ORDER BY id LIMIT 2000),
 copied AS (INSERT INTO findi.auto_part_offers(store_id,part_id,branch_id,stock,availability,state,confirmed_at)
 SELECT p.store_id,p.id,b.id,p.stock,p.availability,p.state,p.confirmed_at FROM batch p JOIN findi.auto_branches b ON b.store_id=p.store_id AND b.is_primary ON CONFLICT DO NOTHING)
 SELECT id INTO last_id FROM batch ORDER BY id DESC LIMIT 1;
 EXIT WHEN last_id IS NULL;
 END LOOP;
 IF EXISTS(SELECT FROM findi.auto_parts p LEFT JOIN findi.auto_part_offers o ON o.part_id=p.id WHERE o.part_id IS NULL OR
 (p.stock,p.state,p.availability,p.confirmed_at) IS DISTINCT FROM (o.stock,o.state,o.availability,o.confirmed_at)) THEN RAISE EXCEPTION 'PRIMARY_OFFER_MISMATCH'; END IF;
END $$;
ALTER TABLE findi.auto_events ADD COLUMN branch_id uuid REFERENCES findi.auto_branches ON DELETE SET NULL;
CREATE FUNCTION findi.aggregate_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO findi.auto_branch_daily(day,store_id,branch_id,part_id,views,calls,whatsapp)
 SELECT (NEW.created_at AT TIME ZONE 'America/Santiago')::date,p.store_id,NEW.branch_id,p.id,
 (NEW.name='view')::int,(NEW.name='call')::int,(NEW.name='whatsapp')::int
 FROM findi.auto_parts p WHERE p.id=NEW.resource::uuid
 ON CONFLICT(store_id,branch_id,day,part_id) DO UPDATE SET views=auto_branch_daily.views+excluded.views,
 calls=auto_branch_daily.calls+excluded.calls,whatsapp=auto_branch_daily.whatsapp+excluded.whatsapp;
 RETURN NEW;
END $$;
CREATE TRIGGER aggregate_event AFTER INSERT ON findi.auto_events FOR EACH ROW
 WHEN (NEW.name IN ('view','call','whatsapp') AND NEW.resource ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
 EXECUTE FUNCTION findi.aggregate_event();
INSERT INTO findi.auto_branch_daily(day,store_id,part_id,views,calls,whatsapp)
 SELECT (e.created_at AT TIME ZONE 'America/Santiago')::date,p.store_id,p.id,
 count(*) FILTER(WHERE e.name='view'),count(*) FILTER(WHERE e.name='call'),count(*) FILTER(WHERE e.name='whatsapp')
 FROM findi.auto_events e JOIN findi.auto_parts p ON p.id::text=e.resource WHERE e.name IN ('view','call','whatsapp')
 GROUP BY 1,2,3 ON CONFLICT DO NOTHING;
-- Access must be reviewed after an interruption, even when no maintenance job ran.
CREATE FUNCTION findi.review_business_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.auto_private->'subscription'->>'planId'='business' OR NEW.auto_private->'subscription'->>'planId'='business')
 AND (coalesce(OLD.auto_private->'subscription'->>'planId'='business' AND (OLD.auto_private->'subscription'->>'paidUntil')::timestamptz>now(),false)
 IS DISTINCT FROM coalesce(NEW.auto_private->'subscription'->>'planId'='business' AND (NEW.auto_private->'subscription'->>'paidUntil')::timestamptz>now(),false)) THEN
 UPDATE findi.auto_branches SET status='paused',revision=revision+1,updated_at=now() WHERE store_id=NEW.id AND NOT is_primary AND status='active';
 UPDATE findi.auto_branch_members SET revoked_at=now() WHERE store_id=NEW.id AND revoked_at IS NULL;
 UPDATE findi.auto_branch_invites SET status='revoked' WHERE store_id=NEW.id AND status='pending';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER review_business_access AFTER UPDATE OF auto_private ON findi.stores FOR EACH ROW
 WHEN (OLD.auto_private->'subscription' IS DISTINCT FROM NEW.auto_private->'subscription')
 EXECUTE FUNCTION findi.review_business_access();
COMMIT;
