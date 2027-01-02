BEGIN;
UPDATE findi.ad_settings SET config=config || '{"price":39980,"discount":50}';
ALTER TABLE findi.ad_campaigns
 ADD COLUMN store_id text REFERENCES findi.stores(id),
 ADD COLUMN stage text NOT NULL DEFAULT 'review' CHECK(stage IN ('draft','review','rejected','paused','approved')),
 ADD COLUMN reason text,
 ADD COLUMN mobile_preview bytea,
 ADD COLUMN desktop_preview bytea;
UPDATE findi.ad_campaigns SET stage=CASE WHEN enabled THEN 'approved' WHEN confirmed_at IS NOT NULL THEN 'paused' ELSE 'review' END;
ALTER TABLE findi.ad_campaigns ADD CONSTRAINT ad_approved CHECK(NOT enabled OR (stage='approved' AND mobile_preview IS NULL AND desktop_preview IS NULL));
CREATE INDEX seller_ads ON findi.ad_campaigns(store_id,updated DESC,id);
CREATE INDEX ads_review ON findi.ad_campaigns(stage,updated DESC);
GRANT DELETE ON findi.ad_campaigns TO findi_backend;
COMMIT;
