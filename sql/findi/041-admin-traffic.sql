BEGIN;
-- No route or timestamp is attached to a visitor token.
CREATE TABLE findi.auto_traffic_unique (
  period text NOT NULL CHECK (period IN ('day','week','month')),
  starts date NOT NULL,
  token char(64) NOT NULL,
  PRIMARY KEY(period,starts,token)
);
CREATE TABLE findi.auto_traffic_daily (
  day date PRIMARY KEY,
  views bigint NOT NULL,
  visitors bigint NOT NULL
);
CREATE TABLE findi.auto_traffic_pages (
  day date NOT NULL, page text NOT NULL, part text NOT NULL DEFAULT '',
  views bigint NOT NULL, PRIMARY KEY(day,page,part)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['auto_traffic_unique','auto_traffic_daily','auto_traffic_pages'] LOOP
   EXECUTE format('REVOKE ALL ON findi.%I FROM PUBLIC',t);
   EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON findi.%I TO findi_backend',t);
   EXECUTE format('ALTER TABLE findi.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('CREATE POLICY trusted_backend ON findi.%I TO findi_backend USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
COMMIT;
