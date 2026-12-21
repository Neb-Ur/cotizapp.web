import { createHash } from "node:crypto";
import { TERMS_VERSION } from "../../lib/automotive/domain.js";

export function assertDemoTarget(env, productionUrl) {
  if (!/^rfc-auto-validation-demo-/.test(env.NEON_BRANCH || ""))
    throw new Error("DEMO_BRANCH_REQUIRED");
  const target = new URL(env.DATABASE_URL);
  const source = new URL(productionUrl);
  const direct = (host) => host.replace("-pooler.", ".");
  if (
    !env.AUTO_VALIDATION_HOST ||
    target.hostname !== env.AUTO_VALIDATION_HOST ||
    direct(target.hostname) === direct(source.hostname)
  )
    throw new Error("DEMO_PRODUCTION_TARGET_REJECTED");
  if (env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099")
    throw new Error("DEMO_AUTH_EMULATOR_REQUIRED");
}

export function demoId(key) {
  const bytes = createHash("sha256")
    .update("trovio:demo:v1:" + key)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = bytes.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const donors = [
  {
    key: "a-yaris",
    owner: "vendor",
    make: "Toyota",
    model: "Yaris",
    year: 2014,
  },
  {
    key: "b-yaris",
    owner: "other",
    make: "Toyota",
    model: "Yaris",
    year: 2014,
  },
  { key: "a-rio", owner: "vendor", make: "Kia", model: "Rio", year: 2016 },
  {
    key: "b-accent",
    owner: "other",
    make: "Hyundai",
    model: "Accent",
    year: 2017,
  },
];
export const DEMO_PARTS = [
  {
    key: "portalon-bueno",
    owner: "vendor",
    donor: "a-yaris",
    name: "Portalón",
    price: 120000,
    description: "Incluye vidrio y cerradura.",
  },
  {
    key: "portalon-detalles",
    owner: "other",
    donor: "b-yaris",
    name: "Portalón",
    price: 80000,
    condition: "con_detalles",
    description: "Abolladura pequeña en la esquina inferior.",
  },
  {
    key: "portalon-reparar",
    owner: "other",
    donor: "b-yaris",
    name: "Portalón",
    price: 40000,
    condition: "para_reparar",
    description: "Bisagras dañadas y vidrio faltante. Requiere reparación.",
  },
  {
    key: "alternador-cotizar",
    owner: "vendor",
    donor: "a-yaris",
    name: "Alternador",
    price: null,
    description: "Precio pendiente; permite probar A cotizar.",
  },
  {
    key: "radiador",
    owner: "vendor",
    donor: "a-yaris",
    name: "Radiador",
    price: 45000,
    description: "Incluye soportes.",
  },
  {
    key: "foco-delantero",
    owner: "vendor",
    donor: "a-yaris",
    name: "Foco delantero izquierdo",
    price: 25000,
    condition: "con_detalles",
    description: "Rayas superficiales en la mica.",
  },
  {
    key: "parachoques",
    owner: "other",
    donor: "b-yaris",
    name: "Parachoques delantero",
    price: 35000,
    condition: "para_reparar",
    description: "Fisura y fijaciones rotas. Necesita reparación.",
  },
  {
    key: "espejo",
    owner: "other",
    donor: "b-yaris",
    name: "Espejo derecho",
    price: 18000,
    description: "Incluye carcasa y vidrio.",
  },
  {
    key: "caja-rio",
    owner: "vendor",
    donor: "a-rio",
    name: "Caja de cambios",
    price: 190000,
    description: "Caja manual; confirmar aplicación al consultar.",
  },
  {
    key: "arranque-accent",
    owner: "other",
    donor: "b-accent",
    name: "Motor de arranque",
    price: 65000,
    description: "Unidad completa.",
  },
  {
    key: "capo",
    owner: "other",
    donor: "b-yaris",
    name: "Capó",
    price: 55000,
    condition: "con_detalles",
    description: "Pintura rayada; necesita repintado.",
  },
  {
    key: "puerta",
    owner: "vendor",
    donor: "a-yaris",
    name: "Puerta trasera izquierda",
    price: 75000,
    description: "Incluye manilla exterior.",
  },
  {
    key: "foco-2015",
    owner: "other",
    name: "Foco trasero derecho",
    price: 32000,
    vehicle: { make: "Toyota", model: "Yaris", year: 2015 },
    description: "Pieza suelta de otro año para probar el filtro exacto.",
  },
  {
    key: "portalon-vendido",
    owner: "vendor",
    donor: "a-yaris",
    name: "Portalón vendido",
    price: 110000,
    availability: "vendida",
    description: "Ejemplo vendido; no aparece entre disponibles.",
  },
  {
    key: "alternador-borrador",
    owner: "other",
    donor: "b-yaris",
    name: "Alternador en borrador",
    price: null,
    state: "borrador",
    description: "Ejemplo privado para editar desde el inventario.",
  },
];

export async function seedDemoInventory(service, actors) {
  const stores = {};
  for (const [owner, name, commune] of [
    ["vendor", "Desarmaduría Demo A · Pruebas", "Santiago"],
    ["other", "Desarmaduría Demo B · Pruebas", "Maipú"],
  ]) {
    const actor = actors[owner];
    const store = await service.owner(actor, undefined, true);
    if (actor.profile?.auto_terms_version !== TERMS_VERSION)
      throw new Error("DEMO_ACTOR_TERMS_REQUIRED");
    await service.pool.query(
      "UPDATE findi.stores SET business_name=$2,business_type='desarmaduria',commune=$3,public_phone=NULL,auto_profile=$4,auto_revision=auto_revision+1 WHERE id=$1 AND owner_id=$5",
      [
        store.id,
        name,
        commune,
        {
          verificationMethod: store.auto_profile.verificationMethod,
          pickup: "DEMO: inventario ficticio, sin retiro ni venta real.",
          whatsapp: false,
          brands:
            owner === "vendor" ? ["Toyota", "Kia"] : ["Toyota", "Hyundai"],
        },
        actor.uid,
      ],
    );
    stores[owner] = store.id;
  }
  for (const donor of donors) {
    const id = demoId(donor.key);
    const prior = await service.one(
      "SELECT revision FROM findi.auto_donors WHERE id=$1",
      [id],
    );
    await service.saveDonor(actors[donor.owner], {
      ...donor,
      id,
      revision: prior?.revision || 0,
      state: "publicado",
      internalCode: "DEMO-" + donor.key.toUpperCase(),
      notes: "DEMO: vehículo ficticio para probar el inventario.",
    });
  }
  for (const owner of ["vendor", "other"]) {
    const parts = [];
    for (const item of DEMO_PARTS.filter((p) => p.owner === owner)) {
      const id = demoId(item.key);
      const prior = await service.one(
        "SELECT revision FROM findi.auto_parts WHERE id=$1",
        [id],
      );
      parts.push({
        condition: "buen_estado",
        availability: "disponible",
        state: "publicado",
        ...item,
        id,
        revision: prior?.revision || 0,
        donorId: item.donor ? demoId(item.donor) : null,
        internalCode: "DEMO-" + item.key.toUpperCase(),
        description: "DEMO: pieza ficticia para pruebas. " + item.description,
      });
    }
    await service.saveParts(actors[owner], parts);
  }
  return {
    pieces: DEMO_PARTS.length,
    available: 13,
    sold: 1,
    drafts: 1,
    donors: donors.length,
    stores: Object.values(stores),
  };
}
