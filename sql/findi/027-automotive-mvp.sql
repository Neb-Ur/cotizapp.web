BEGIN;
-- Preserve the previous domain and identities. No legacy catalog data is deleted.
ALTER TABLE findi.users ADD COLUMN legacy_role text;
UPDATE findi.users SET legacy_role=role;
ALTER TABLE findi.users DROP CONSTRAINT users_role_check;
ALTER TABLE findi.users ADD CONSTRAINT users_role_check CHECK(role IN ('comprador','admin','maestro','ferreteria'));
ALTER TABLE findi.users ADD COLUMN auto_terms_version text;
ALTER TABLE findi.users ADD COLUMN auto_terms_at timestamptz;
ALTER TABLE findi.stores DROP CONSTRAINT stores_business_type_check;
ALTER TABLE findi.stores ADD CONSTRAINT stores_business_type_check CHECK(business_type IN ('ferreteria','desarmaduria','repuestera'));
ALTER TABLE findi.stores ADD COLUMN auto_status text NOT NULL DEFAULT 'pendiente_activacion' CHECK(auto_status IN ('pendiente_activacion','activo','pausado','suspendido'));
ALTER TABLE findi.stores ADD COLUMN auto_verified_at timestamptz;
ALTER TABLE findi.stores ADD COLUMN auto_agreement_version text;
ALTER TABLE findi.stores ADD COLUMN auto_profile jsonb NOT NULL DEFAULT '{}';
ALTER TABLE findi.stores ADD COLUMN auto_private jsonb NOT NULL DEFAULT '{}';
ALTER TABLE findi.stores ADD COLUMN auto_revision integer NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX auto_one_owner ON findi.stores(owner_id) WHERE business_type IN ('desarmaduria','repuestera');

ALTER TABLE findi.auto_donors ALTER COLUMN year DROP NOT NULL;
ALTER TABLE findi.auto_donors ADD COLUMN state text NOT NULL DEFAULT 'publicado' CHECK(state IN ('borrador','publicado','archivado'));
ALTER TABLE findi.auto_donors ADD COLUMN details jsonb NOT NULL DEFAULT '{}';
ALTER TABLE findi.auto_donors ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE findi.auto_parts ALTER COLUMN donor_id DROP NOT NULL;
ALTER TABLE findi.auto_parts ALTER COLUMN price DROP NOT NULL;
ALTER TABLE findi.auto_parts ADD COLUMN state text NOT NULL DEFAULT 'publicado' CHECK(state IN ('borrador','publicado','pausado','archivado'));
ALTER TABLE findi.auto_parts ADD COLUMN availability text NOT NULL DEFAULT 'lista' CHECK(availability IN ('lista','desmontar','consultar','agotada'));
ALTER TABLE findi.auto_parts ADD COLUMN confirmed_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE findi.auto_parts ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE findi.auto_parts ADD COLUMN details jsonb NOT NULL DEFAULT '{}';
ALTER TABLE findi.auto_parts ADD COLUMN applications jsonb NOT NULL DEFAULT '[]';
ALTER TABLE findi.auto_parts ADD CONSTRAINT auto_part_store FOREIGN KEY(store_id) REFERENCES findi.stores(id);
CREATE INDEX auto_parts_reference ON findi.auto_parts(lower(part_number));

CREATE TABLE findi.auto_applications (
 id uuid PRIMARY KEY, data jsonb NOT NULL,
 email text NOT NULL, tax_id text, state text NOT NULL DEFAULT 'recibida'
 CHECK(state IN ('recibida','en_revision','informacion_pendiente','aprobada','rechazada')),
 notes text NOT NULL DEFAULT '', evidence text NOT NULL DEFAULT '', reviewed_by text REFERENCES findi.users(id),
 store_id text REFERENCES findi.stores(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auto_applications_email ON findi.auto_applications(lower(email));
CREATE UNIQUE INDEX auto_tax_id_unique ON findi.stores(lower(tax_id)) WHERE business_type IN ('desarmaduria','repuestera') AND tax_id IS NOT NULL;
CREATE TABLE findi.auto_invitations (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES findi.auto_applications(id), email text NOT NULL,
 token_hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, accepted_at timestamptz, revoked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE findi.auto_quotes (
 id uuid PRIMARY KEY, buyer_id text NOT NULL REFERENCES findi.users(id), vehicle jsonb NOT NULL, contact jsonb NOT NULL,
 state text NOT NULL DEFAULT 'abierta' CHECK(state IN ('abierta','cerrada','cancelada','vencida')),
 contacted_store text, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 closed_at timestamptz, reminder_at timestamptz, UNIQUE(id,buyer_id)
);
CREATE INDEX auto_quotes_buyer ON findi.auto_quotes(buyer_id,created_at DESC);
CREATE TABLE findi.auto_quote_lines (
 id uuid PRIMARY KEY, quote_id uuid NOT NULL REFERENCES findi.auto_quotes(id) ON DELETE CASCADE,
 position integer NOT NULL, data jsonb NOT NULL, UNIQUE(quote_id,position), UNIQUE(id,quote_id)
);
CREATE TABLE findi.auto_recipients (
 id uuid PRIMARY KEY, quote_id uuid NOT NULL REFERENCES findi.auto_quotes(id) ON DELETE CASCADE,
 store_id text NOT NULL REFERENCES findi.stores(id), state text NOT NULL DEFAULT 'pendiente'
 CHECK(state IN ('pendiente','respondida','sin_disponibilidad')), draft jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(quote_id,store_id)
);
CREATE INDEX auto_recipients_store ON findi.auto_recipients(store_id,created_at DESC);
CREATE TABLE findi.auto_responses (
 id uuid PRIMARY KEY, recipient_id uuid NOT NULL REFERENCES findi.auto_recipients(id), revision integer NOT NULL,
 data jsonb NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(recipient_id,revision)
);
CREATE TABLE findi.auto_media (
 id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES findi.users(id), store_id text REFERENCES findi.stores(id),
 target_type text NOT NULL CHECK(target_type IN ('auto','pieza','solicitud','respuesta')),
 target_id uuid NOT NULL, private boolean NOT NULL, url text, thumbnail_url text,
 storage_path text, thumbnail_path text, content bytea, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((private AND content IS NOT NULL AND url IS NULL) OR (NOT private AND url IS NOT NULL))
);
CREATE INDEX auto_media_target ON findi.auto_media(target_type,target_id);
CREATE TABLE findi.auto_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_key text NOT NULL UNIQUE,
 email text NOT NULL, subject text NOT NULL, payload jsonb NOT NULL,
 state text NOT NULL DEFAULT 'pendiente' CHECK(state IN ('pendiente','enviando','enviado','fallido','cancelado')),
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz,
 last_error text, provider_id text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auto_outbox_pending ON findi.auto_outbox(available_at) WHERE state IN ('pendiente','fallido','enviando');
CREATE TABLE findi.auto_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id text, action text NOT NULL, resource text NOT NULL,
 reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE findi.auto_reports (
 id uuid PRIMARY KEY, reporter_id text REFERENCES findi.users(id), data jsonb NOT NULL,
 state text NOT NULL DEFAULT 'recibido' CHECK(state IN ('recibido','resuelto')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE findi.auto_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, resource text,
 created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['auto_applications','auto_invitations','auto_quotes','auto_quote_lines','auto_recipients','auto_responses','auto_media','auto_outbox','auto_audit','auto_reports','auto_events'] LOOP
  EXECUTE format('ALTER TABLE findi.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY trusted_backend ON findi.%I TO findi_backend USING (true) WITH CHECK (true)',t);
  EXECUTE format('REVOKE ALL ON findi.%I FROM PUBLIC',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON findi.%I TO findi_backend',t);
 END LOOP;
END $$;
COMMIT;
