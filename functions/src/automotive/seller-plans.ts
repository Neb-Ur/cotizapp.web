export const branchManagementEnabled = false;
export const subscriptionSalesEnabled = false;
export const SELLER_PLANS = [
  {
    id: 'gratis',
    branchLimit: 1,
    name: 'Gratis',
    activeLimit: 100,
    donorLimit: 5,
    photoLimit: 1,
    featuredLimit: 0,
    homepage: false,
    statsDays: 7,
    advancedStats: false,
    monthlyClp: 0,
    available: true,
  },
  {
    id: 'crecimiento',
    branchLimit: 3,
    name: 'Crecimiento',
    activeLimit: 250,
    donorLimit: 25,
    photoLimit: 5,
    featuredLimit: 5,
    homepage: false,
    statsDays: 30,
    advancedStats: true,
    monthlyClp: 9990,
    available: false,
  },
  {
    id: 'profesional',
    branchLimit: 5,
    name: 'Profesional',
    activeLimit: 1000,
    donorLimit: 100,
    photoLimit: 10,
    featuredLimit: 15,
    homepage: true,
    statsDays: 90,
    advancedStats: true,
    monthlyClp: 19990,
    available: false,
  },
  {
    id: 'basica',
    branchLimit: 1,
    name: 'Básica (prueba)',
    activeLimit: 50,
    donorLimit: null,
    photoLimit: 1,
    featuredLimit: 0,
    homepage: false,
    statsDays: 7,
    advancedStats: false,
    monthlyClp: 1100,
    available: false,
  },
] as const;

// Kept outside the checkout catalogue until commercial approval.
export const BUSINESS = {
  id: 'business',
  name: 'Business',
  activeLimit: null,
  donorLimit: null,
  photoLimit: 10,
  featuredLimit: 40,
  homepage: true,
  statsDays: 365,
  advancedStats: true,
  monthlyClp: 79990,
  available: false,
  branchLimit: 10,
  team: true,
} as const;
// An administrator grants this benefit; it is never a checkout product.
export const FOUNDER = {
  ...BUSINESS,
  id: 'fundador',
  name: 'Fundador',
  activeLimit: 200,
  donorLimit: 10,
  photoLimit: null,
  featuredLimit: null,
  branchLimit: 2,
  monthlyClp: 0,
  earlyAccess: true,
} as const;
export const entitlementPlans = [...SELLER_PLANS, BUSINESS, FOUNDER];
export const isFounder = (data: any) => typeof data?.founderAt === 'string';
export const founderSql = "jsonb_typeof(s.auto_private->'founderAt')='string'";
export const storePlanSql = `CASE WHEN ${founderSql} THEN 'fundador'
  WHEN (s.auto_private->'subscription'->>'paidUntil')::timestamptz>now()
  AND s.auto_private->'subscription'->>'planId' IN ('basica','crecimiento','profesional','business')
  THEN s.auto_private->'subscription'->>'planId' ELSE 'gratis' END`;
// A listing at any active branch consumes one store-wide loose slot, never one per offer.
export const anyActiveOfferSql = (alias: string) => `EXISTS(SELECT 1 FROM findi.auto_part_offers o
 JOIN findi.auto_branches br ON br.id=o.branch_id AND br.store_id=o.store_id
 WHERE o.part_id=${alias}.id AND o.store_id=${alias}.store_id AND o.state='publicado'
 AND o.stock>0 AND br.status='active' AND NOT br.suspended)`;


const rotationWeights = new Map([
  ['crecimiento', 2],
  ['profesional', 3],
  ['business', 5],
  ['fundador', 5],
]);
export function searchWeight(planId: string) {
  return rotationWeights.get(planId) ?? 1;
}
