BEGIN;
GRANT SELECT,UPDATE ON findi.ad_settings TO findi_backend;
GRANT SELECT,INSERT,UPDATE ON findi.ad_campaigns,findi.ad_metrics TO findi_backend;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['ad_settings','ad_campaigns','ad_metrics'] LOOP
  EXECUTE format('ALTER TABLE findi.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY trusted_backend ON findi.%I TO findi_backend USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
COMMIT;
