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
    monthlyClp: 200,
    available: false,
  },
  {
    id: 'profesional',
    name: 'Profesional',
    activeLimit: 1000,
    monthlyClp: 500,
    available: false,
  },
] as const;
