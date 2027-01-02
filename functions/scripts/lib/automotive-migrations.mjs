export const MVP_MIGRATIONS = Object.freeze([
  "026-auto-parts-catalog.sql",
  "027-automotive-mvp.sql",
  "028-automotive-delivery-integrity.sql",
  "029-simple-piece-listings.sql",
  "030-self-service-stores.sql",
]);
export const RETIRED_TABLES_MIGRATION = "031-remove-retired-tables.sql";

// Verify an already-applied cleanup on every deploy, but only apply it after the
// compatible API and scheduled worker have replaced their deployed predecessors.
export function automotiveMigrationPlan(
  baseline,
  applied,
  afterDeployment = false,
) {
  return [
    ...baseline,
    ...MVP_MIGRATIONS,
    ...(afterDeployment || applied.includes(RETIRED_TABLES_MIGRATION)
      ? [RETIRED_TABLES_MIGRATION]
      : []),
    "032-piece-conditions.sql",
    "033-vehicle-model-reference.sql",
    "034-chile-vehicle-reference.sql",
    "035-curated-chile-models.sql",
    "036-piece-quantities.sql",
    "037-business-profile.sql",
    "038-seller-benefits.sql",
    ...(afterDeployment || applied.includes(RETIRED_TABLES_MIGRATION) ? ["039-business.sql", "040-chilean-territories.sql", "041-admin-traffic.sql", "042-business-verification.sql", "043-search-exposure.sql", "044-customer-reviews.sql", "045-independent-donor-quota.sql", "046-review-author.sql", "047-pending-privacy.sql", "048-external-catalog.sql", "049-external-photos.sql", "050-catalog-sync.sql", "051-external-search.sql", "052-catalog-filters.sql", "053-store-rights.sql", "054-indexed-stores.sql", "055-index-review.sql", "056-current-price.sql", "057-advertising.sql", "058-advertising-access.sql", "059-seller-ads.sql"] : []),
  ];
}
export function assertCleanupRelease(expected, health) {
  if (
    !/^[a-f0-9]{40}$/.test(expected || "") ||
    health?.ok !== true ||
    health.data?.status !== "ok" ||
    health.data?.release !== expected
  ) {
    throw new Error("AUTO_CATALOG_CLEANUP_REQUIRES_DEPLOYED_RELEASE");
  }
}
