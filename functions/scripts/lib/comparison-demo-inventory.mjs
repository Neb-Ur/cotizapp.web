import { GENERATED_DEMO_PARTS } from "./generated-demo-inventory.mjs";

const base = GENERATED_DEMO_PARTS.find((p) => p.key === "compresor-ac");
const conditions = [
  ["nuevo", "Unidad nueva de ejemplo, sin instalación."],
  ["buen_estado", "Unidad usada de ejemplo, sin daños declarados."],
  [
    "con_detalles",
    "Marcas de uso y desgaste de la polea; requiere revisión antes de instalar.",
  ],
  [
    "en_desarme",
    "Unidad pendiente de desmontaje y revisión. Plazo por confirmar.",
  ],
  [
    "para_reparar",
    "Unidad sin diagnóstico, solo para reparación o repuestos; no instalar sin evaluación.",
  ],
];
const prices = {
  vendor: [180000, 95000, 65000, null, 25000],
  other: [165000, 88000, 58000, 45000, 20000],
};

// Same reference vehicle and part number across both stores: only seller, condition,
// price and publication/availability change. Existing demo records stay untouched.
export const COMPARISON_DEMO_PARTS = ["vendor", "other"].flatMap((owner) => [
  ...conditions.map(([condition, description], i) => ({
    ...base,
    key: `comparison-compresor-${owner}-${condition}`,
    owner,
    partNumber: "DEMO-COMP-2014",
    condition,
    price: prices[owner][i],
    state: "publicado",
    availability: "disponible",
    description: `${description} Escenario comparativo: mismo compresor de referencia Toyota Yaris 2014 en ambos negocios. Foto ilustrativa compartida; no representa el estado de una unidad real.`,
  })),
  ...["vendida", "borrador", "pausado", "archivado"].map((scenario) => ({
    ...base,
    key: `comparison-compresor-${owner}-${scenario}`,
    owner,
    partNumber: "DEMO-COMP-2014",
    price: owner === "vendor" ? 80000 : 75000,
    state: scenario === "vendida" ? "publicado" : scenario,
    availability: scenario === "vendida" ? "vendida" : "disponible",
    description: `Escenario de prueba ${scenario}: mismo compresor Toyota Yaris 2014. La foto es ilustrativa y compartida entre escenarios.`,
  })),
]);
