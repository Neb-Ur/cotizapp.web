BEGIN;
CREATE TABLE findi.ad_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  config jsonb NOT NULL
);
INSERT INTO findi.ad_settings(config) VALUES ('{"commercial":true,"house":true,"reserve":20,"slots":5,"seconds":6,"link":true,"targeted":true}');
CREATE TABLE findi.ad_campaigns (
  id uuid PRIMARY KEY, data jsonb NOT NULL,
  starts date, ends date, enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1, updated timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz, confirmed_by text,
  CHECK(NOT enabled OR (starts IS NOT NULL AND ends IS NOT NULL AND ends>=starts AND
    (data->>'payment'='courtesy' OR (data->>'payment'='transfer' AND confirmed_at IS NOT NULL))))
);
CREATE INDEX ad_active ON findi.ad_campaigns(ends,starts) WHERE enabled;
CREATE TABLE findi.ad_metrics (
  day date NOT NULL, campaign text NOT NULL, views integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0, whatsapp integer NOT NULL DEFAULT 0,
  PRIMARY KEY(campaign,day)
);
COMMIT;
