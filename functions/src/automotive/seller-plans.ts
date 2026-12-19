export const SELLER_PLANS = [
  {
    id: 'gratis',
    name: 'Gratis',
    activeLimit: 50,
    monthlyClp: 0,
    available: true,
  },
  {
    id: 'crecimiento',
    name: 'Crecimiento',
    activeLimit: 250,
    monthlyClp: 19990,
    available: false,
  },
  {
    id: 'profesional',
    name: 'Profesional',
    activeLimit: 1000,
    monthlyClp: 49990,
    available: false,
  },
] as const;
// Only the free plan is enabled until paid entitlements and prices are validated.
export const ACTIVE_SELLER_PLAN = SELLER_PLANS[0];
