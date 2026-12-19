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
    monthlyClp: 1000,
    available: false,
  },
  {
    id: 'profesional',
    name: 'Profesional',
    activeLimit: 1000,
    monthlyClp: 1100,
    available: false,
  },
] as const;
