export const subscriptionSalesEnabled = false;
export const SELLER_PLANS = [
  {
    id: 'gratis',
    name: 'Gratis',
    activeLimit: 100,
    donorLimit: 10,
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
    name: 'Crecimiento',
    activeLimit: 250,
    donorLimit: null,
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
    name: 'Profesional',
    activeLimit: 1000,
    donorLimit: null,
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
  branchLimit: 5,
  team: true,
} as const;
export const entitlementPlans = [...SELLER_PLANS, BUSINESS];

const rotationWeights = new Map([
  ['crecimiento', 2],
  ['profesional', 3],
  ['business', 5],
]);
export function searchWeight(planId: string) {
  return rotationWeights.get(planId) ?? 1;
}
