-- Remove the retired catalog, onboarding and infrastructure after the compatible
-- backend has been deployed. The pre-deploy runner defers this migration.
-- Keep the immutable migration history and the 14 live MVP tables intact.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- These triggers write to the old geographic linking tables on account/store saves.
DROP TRIGGER IF EXISTS sync_user_location ON findi.users;
DROP TRIGGER IF EXISTS sync_store_location ON findi.stores;
ALTER TABLE findi.stores DROP CONSTRAINT IF EXISTS stores_ip_report_id_fkey;

UPDATE findi.auto_outbox SET state='cancelado',last_error=NULL
 WHERE payload->>'kind'='invitation' AND state IN ('pendiente','fallido','enviando');

DROP VIEW IF EXISTS findi.latest_store_analytics, findi.public_offers, findi.public_products;

-- Deliberately list the targets and use RESTRICT (no CASCADE). An unexpected
-- dependency must roll back the whole transaction rather than remove live data.
DROP TABLE
 findi.account_deletion_jobs,
 findi.account_locations,
 findi.account_preferences,
 findi.admin_audit_logs,
 findi.app_state,
 findi.attribute_definitions,
 findi.attribute_options,
 findi.auto_applications,
 findi.auto_invitations,
 findi.brand_uses,
 findi.brands,
 findi.catalog_revisions,
 findi.catalog_search_documents,
 findi.categories,
 findi.cities,
 findi.city_communes,
 findi.communes,
 findi.consent_events,
 findi.contact_messages,
 findi.content_rights,
 findi.countries,
 findi.deletion_receipts,
 findi.families,
 findi.governance_evidence,
 findi.import_batches,
 findi.import_rows,
 findi.ip_report_events,
 findi.ip_reports,
 findi.job_runs,
 findi.legal_documents,
 findi.marketing_suppressions,
 findi.media_assets,
 findi.offer_history,
 findi.outbox_events,
 findi.price_reports,
 findi.privacy_requests,
 findi.product_attributes,
 findi.product_content_rights,
 findi.product_models,
 findi.product_requests,
 findi.products,
 findi.provinces,
 findi.public_cache_artifacts,
 findi.quotation_items,
 findi.quotation_verifications,
 findi.quotations,
 findi.regions,
 findi.security_incidents,
 findi.seo_routes,
 findi.store_agreements,
 findi.store_daily_analytics,
 findi.store_daily_top_products,
 findi.store_event_counters,
 findi.store_locations,
 findi.store_products,
 findi.store_reviews,
 findi.subcategories,
 findi.visit_daily_keys,
 findi.visit_daily_totals;

DROP FUNCTION IF EXISTS findi.sync_location_links();
DROP FUNCTION IF EXISTS findi.location_label(text);
DROP FUNCTION IF EXISTS findi.check_attribute_type();
DROP FUNCTION IF EXISTS findi.check_item_offer_identity();
DROP FUNCTION IF EXISTS findi.enforce_quotation_limit();
DROP FUNCTION IF EXISTS findi.owns_quotation(text);
DROP FUNCTION IF EXISTS findi.prevent_incompatible_attribute_type();
DROP FUNCTION IF EXISTS findi.prevent_verification_change();

DO $$
DECLARE actual text[];
BEGIN
 SELECT array_agg(tablename::text ORDER BY tablename) INTO actual
 FROM pg_tables WHERE schemaname='findi';
 IF actual IS DISTINCT FROM ARRAY[
  'auto_audit',
  'auto_donors',
  'auto_events',
  'auto_media',
  'auto_outbox',
  'auto_parts',
  'auto_quote_lines',
  'auto_quotes',
  'auto_recipients',
  'auto_reports',
  'auto_responses',
  'auto_vehicle_models',
  'stores',
  'users'
 ]::text[] THEN
  RAISE EXCEPTION 'MVP_TABLE_SET_MISMATCH';
 END IF;
END $$;
COMMIT;
