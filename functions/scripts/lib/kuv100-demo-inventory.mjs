export const KUV100_DEMO_YEARS = [2017, 2019, 2021];

const pieces = [
  {
    key: "headlamp",
    name: "Foco delantero izquierdo",
    system: "Iluminación",
    code: "FOCO",
    prices: [48000, 95000],
  },
  {
    key: "mirror",
    name: "Espejo derecho",
    system: "Carrocería",
    code: "ESPEJO",
    prices: [28000, 55000],
  },
  {
    key: "door",
    name: "Puerta delantera izquierda",
    system: "Carrocería",
    code: "PUERTA",
    prices: [85000, 165000],
  },
  {
    key: "bumper",
    name: "Parachoques delantero",
    system: "Carrocería",
    code: "PARACHOQUES",
    prices: [25000, 115000],
  },
];
const conditions = {
  vendor: [
    ["en_desarme", "buen_estado", "con_detalles", "para_reparar"],
    ["buen_estado", "en_desarme", "en_desarme", "con_detalles"],
    ["en_desarme", "con_detalles", "con_detalles", "para_reparar"],
  ],
  other: [
    ["nuevo", "nuevo", "con_detalles", "nuevo"],
    ["nuevo", "buen_estado", "nuevo", "nuevo"],
    ["nuevo", "buen_estado", "nuevo", "nuevo"],
  ],
};
const descriptions = {
  nuevo: "Pieza nueva de ejemplo, sin instalación.",
  buen_estado: "Pieza usada desmontada, con marcas leves de uso.",
  con_detalles:
    "Pieza usada con rayas, desgaste o marcas visibles; revisar fijaciones y terminación antes de instalar.",
  para_reparar:
    "Parachoques con una esquina fisurada y fijaciones dañadas; requiere reparación antes de instalar.",
};

/** Two existing demo sellers, the same four pieces and three exact reference years. */
export const KUV100_DEMO_PARTS = KUV100_DEMO_YEARS.flatMap((year, yearIndex) =>
  ["vendor", "other"].flatMap((owner, ownerIndex) =>
    pieces.map((piece, i) => {
      const condition = conditions[owner][yearIndex][i];
      const wholeCar = condition === "en_desarme";
      const image = wholeCar
        ? `kuv100-donor-${year}`
        : `kuv100-${piece.key}-${condition === "nuevo" ? "new" : piece.key === "bumper" ? "damaged" : "used"}`;
      return {
        key: `kuv100-${year}-${owner}-${piece.key}`,
        owner,
        name: piece.name,
        system: piece.system,
        vehicle: { make: "Mahindra", model: "KUV100", year },
        partNumber: `DEMO-KUV-${piece.code}-${year}`,
        state: "publicado",
        availability: "disponible",
        condition,
        price:
          wholeCar && year !== 2019
            ? null
            : piece.prices[ownerIndex] + yearIndex * 5000,
        imageKind: wholeCar ? "donor-car" : "detached-part",
        file: `${image}.webp`,
        assetDirectory: "kuv100-demo",
        description:
          (wholeCar
            ? `La foto muestra el auto completo chocado, no la pieza desmontada. Se consulta únicamente por ${piece.name.toLowerCase()}; sigue montada y su estado, precio y desmontaje requieren confirmación. No se vende el auto completo.`
            : descriptions[condition]) +
          ` Referencia de prueba Mahindra KUV100 ${year}; confirmar versión, medidas y aplicación exacta. La imagen es sintética e ilustrativa, no acredita compatibilidad entre años.`,
      };
    }),
  ),
);
