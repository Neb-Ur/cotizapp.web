BEGIN;
-- One physical piece and one reference vehicle per listing. Legacy facts stay archived.
CREATE FUNCTION findi.auto_normalize(value text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT regexp_replace(normalize(lower(trim(value)),NFD),U&'[\0300-\036F]','','g') $$;
CREATE TABLE findi.auto_vehicle_models (
 make text NOT NULL CHECK(length(trim(make)) BETWEEN 1 AND 80),
 model text NOT NULL CHECK(length(trim(model)) BETWEEN 1 AND 80),
 make_key text GENERATED ALWAYS AS (findi.auto_normalize(make)) STORED,
 model_key text GENERATED ALWAYS AS (findi.auto_normalize(model)) STORED,
 PRIMARY KEY(make_key,model_key)
);
INSERT INTO findi.auto_vehicle_models(make,model) VALUES
 ('Toyota','Yaris'),('Toyota','Corolla'),('Toyota','Hilux'),('Toyota','RAV4'),
 ('Hyundai','Accent'),('Hyundai','Elantra'),('Hyundai','Tucson'),('Hyundai','Santa Fe'),
 ('Kia','Rio'),('Kia','Morning'),('Kia','Sportage'),('Chevrolet','Sail'),('Chevrolet','Spark'),('Chevrolet','Aveo'),
 ('Nissan','Versa'),('Nissan','March'),('Nissan','NP300'),('Nissan','X-Trail'),
 ('Suzuki','Swift'),('Suzuki','Alto'),('Suzuki','Baleno'),('Suzuki','Grand Vitara'),
 ('Peugeot','208'),('Peugeot','Partner'),('Citroën','C3'),('Citroën','Berlingo'),
 ('Renault','Clio'),('Renault','Duster'),('Volkswagen','Gol'),('Volkswagen','Golf'),
 ('Ford','Fiesta'),('Ford','Ranger'),('Mazda','3'),('Mazda','CX-5'),('Honda','Civic'),('Honda','CR-V'),
 ('Mitsubishi','L200'),('Subaru','Impreza'),('Subaru','Forester');
INSERT INTO findi.auto_vehicle_models(make,model)
 SELECT DISTINCT trim(make),trim(model) FROM findi.auto_donors WHERE trim(make)<>'' AND trim(model)<>'' ON CONFLICT DO NOTHING;
INSERT INTO findi.auto_vehicle_models(make,model)
 SELECT DISTINCT trim(a->>'make'),trim(a->>'model') FROM findi.auto_parts p CROSS JOIN LATERAL jsonb_array_elements(p.applications) a
 WHERE length(trim(a->>'make')) BETWEEN 1 AND 80 AND length(trim(a->>'model')) BETWEEN 1 AND 80 ON CONFLICT DO NOTHING;
ALTER TABLE findi.auto_vehicle_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY trusted_backend ON findi.auto_vehicle_models TO findi_backend USING(true) WITH CHECK(true);
REVOKE ALL ON findi.auto_vehicle_models FROM PUBLIC;
GRANT SELECT,INSERT ON findi.auto_vehicle_models TO findi_backend;
ALTER TABLE findi.auto_parts ADD COLUMN vehicle_make text NOT NULL DEFAULT '';
ALTER TABLE findi.auto_parts ADD COLUMN vehicle_model text NOT NULL DEFAULT '';
ALTER TABLE findi.auto_parts ADD COLUMN vehicle_year smallint CHECK(vehicle_year>=1886);
UPDATE findi.auto_parts p SET vehicle_make=d.make,vehicle_model=d.model,vehicle_year=d.year FROM findi.auto_donors d WHERE d.id=p.donor_id AND d.store_id=p.store_id;
UPDATE findi.auto_parts SET vehicle_make=coalesce(applications->0->>'make',''),vehicle_model=coalesce(applications->0->>'model',''),vehicle_year=nullif(applications->0->>'year','')::smallint
 WHERE donor_id IS NULL AND jsonb_array_length(applications)>0;
ALTER TABLE findi.auto_parts DROP CONSTRAINT auto_parts_condition_check;
ALTER TABLE findi.auto_parts DROP CONSTRAINT auto_parts_availability_check;
UPDATE findi.auto_parts SET details=details || jsonb_build_object('legacyCondition',condition,'legacyAvailability',availability,'legacyStock',stock),
 condition=CASE WHEN condition='para_reparar' THEN 'para_reparar' WHEN condition='nuevo' THEN 'buen_estado' ELSE 'con_detalles' END,
 availability=CASE WHEN stock=0 OR availability='agotada' THEN 'vendida' ELSE 'disponible' END,
 stock=CASE WHEN stock=0 OR availability='agotada' THEN 0 ELSE 1 END;
-- Unknown historical condition is never promoted to good condition.
UPDATE findi.auto_parts SET description='Estado por revisar con el negocio. Publicación anterior a la simplificación.',
 details=jsonb_set(details,'{description}','"Estado por revisar con el negocio. Publicación anterior a la simplificación."')
 WHERE condition IN ('con_detalles','para_reparar') AND trim(coalesce(details->>'description',description,''))='';
ALTER TABLE findi.auto_parts ADD CONSTRAINT auto_parts_condition_check CHECK(condition IN ('buen_estado','con_detalles','para_reparar'));
ALTER TABLE findi.auto_parts ALTER COLUMN availability SET DEFAULT 'disponible';
ALTER TABLE findi.auto_parts ADD CONSTRAINT auto_parts_availability_check CHECK(availability IN ('disponible','vendida'));
ALTER TABLE findi.auto_parts ADD CONSTRAINT auto_parts_single_piece CHECK((availability='disponible' AND stock=1) OR (availability='vendida' AND stock=0));
CREATE INDEX auto_parts_vehicle ON findi.auto_parts(findi.auto_normalize(vehicle_make),findi.auto_normalize(vehicle_model),vehicle_year) WHERE state='publicado' AND availability='disponible';
COMMIT;
