import { demoId } from "./demo-inventory.mjs";
import { TERMS_VERSION, SITE } from "../../lib/automotive/domain.js";

export const MOBILE_DEMO_ACCOUNTS = Object.freeze({
  buyer: {
    uid: "trovio-demo-comprador-20261206",
    email: "demo.comprador@example.test",
  },
  vendor: {
    uid: "trovio-demo-desarmaduria-20261206",
    email: "demo.desarmaduria@example.test",
  },
  other: {
    uid: "trovio-demo-tienda-20261206",
    email: "demo.tienda@example.test",
  },
});
export const MOBILE_DEMO_DONORS = [
  {
    key: "a-yaris",
    owner: "vendor",
    make: "Toyota",
    model: "Yaris",
    year: 2014,
    engine: "1.5",
    transmission: "Manual",
  },
  {
    key: "b-yaris",
    owner: "other",
    make: "Toyota",
    model: "Yaris",
    year: 2014,
    engine: "1.5",
    transmission: "Manual",
  },
  {
    key: "a-rio",
    owner: "vendor",
    make: "Kia",
    model: "Rio",
    year: 2016,
    engine: "1.4",
    transmission: "Manual",
  },
  {
    key: "b-accent",
    owner: "other",
    make: "Hyundai",
    model: "Accent",
    year: 2017,
    engine: "1.4",
    transmission: "Automática",
  },
];
const yaris = { make: "Toyota", model: "Yaris", year: 2014 };
const row = (key, owner, name, condition, price, description, extra = {}) => ({
  key,
  owner,
  name,
  condition,
  price,
  description,
  vehicle: yaris,
  system: "Carrocería",
  image: "carroceria.svg",
  availability: "disponible",
  state: "publicado",
  ...extra,
});
export const MOBILE_DEMO_PARTS = [
  row(
    "a-portalon",
    "vendor",
    "Portalón",
    "buen_estado",
    120000,
    "Incluye vidrio y cerradura.",
    { donor: "a-yaris" },
  ),
  row(
    "b-portalon",
    "other",
    "Portalón",
    "con_detalles",
    80000,
    "Abolladura en la esquina inferior; vidrio incluido.",
    { donor: "b-yaris" },
  ),
  row(
    "a-portalon-desarme",
    "vendor",
    "Portalón",
    "en_desarme",
    95000,
    "Todavía instalado. Desmontaje de 48 a 72 horas.",
    { donor: "a-yaris", leadTime: "48 a 72 horas" },
  ),
  row(
    "b-portalon-reparar",
    "other",
    "Portalón",
    "para_reparar",
    40000,
    "Bisagras dañadas y sin vidrio; requiere reparación.",
    { donor: "b-yaris" },
  ),
  row(
    "a-alternador",
    "vendor",
    "Alternador",
    "nuevo",
    145000,
    "Repuesto nuevo de ejemplo, sin instalación.",
    { system: "Motor", image: "motor.svg", partNumber: "DEMO-ALT-2014" },
  ),
  row(
    "b-alternador",
    "other",
    "Alternador",
    "en_desarme",
    null,
    "Instalado en el auto donante. Precio y desmontaje por confirmar.",
    {
      donor: "b-yaris",
      system: "Motor",
      image: "motor.svg",
      leadTime: "Por confirmar",
    },
  ),
  row(
    "a-radiador",
    "vendor",
    "Radiador",
    "buen_estado",
    45000,
    "Incluye soportes. Confirmar medidas al consultar.",
    { donor: "a-yaris", system: "Motor", image: "motor.svg" },
  ),
  row(
    "b-radiador",
    "other",
    "Radiador",
    "para_reparar",
    22000,
    "Filtración en un costado; debe repararse antes de instalar.",
    { donor: "b-yaris", system: "Motor", image: "motor.svg" },
  ),
  row(
    "a-foco",
    "vendor",
    "Foco delantero izquierdo",
    "nuevo",
    65000,
    "Foco nuevo de ejemplo. Referencia para comparar con el usado.",
    { system: "Iluminación", image: "foco.svg" },
  ),
  row(
    "b-foco",
    "other",
    "Foco delantero izquierdo",
    "con_detalles",
    28000,
    "Mica rayada y una fijación reparada.",
    { donor: "b-yaris", system: "Iluminación", image: "foco.svg" },
  ),
  row(
    "a-parachoques",
    "vendor",
    "Parachoques delantero",
    "para_reparar",
    30000,
    "Fisura central y fijaciones rotas.",
    { donor: "a-yaris" },
  ),
  row(
    "b-parachoques",
    "other",
    "Parachoques delantero",
    "en_desarme",
    48000,
    "Montado en auto donante; entrega posterior al desmontaje.",
    { donor: "b-yaris", leadTime: "2 días hábiles" },
  ),
  row(
    "a-espejo",
    "vendor",
    "Espejo derecho",
    "nuevo",
    38000,
    "Espejo nuevo de ejemplo, carcasa negra.",
  ),
  row(
    "b-espejo",
    "other",
    "Espejo derecho",
    "buen_estado",
    18000,
    "Incluye carcasa y vidrio.",
    { donor: "b-yaris" },
  ),
  row(
    "a-puerta",
    "vendor",
    "Puerta trasera izquierda",
    "buen_estado",
    75000,
    "Incluye manilla exterior.",
    { donor: "a-yaris" },
  ),
  row(
    "b-puerta",
    "other",
    "Puerta trasera izquierda",
    "con_detalles",
    52000,
    "Rayas y golpe leve; requiere repintado.",
    { donor: "b-yaris" },
  ),
  row(
    "a-caja",
    "vendor",
    "Caja de cambios",
    "en_desarme",
    190000,
    "Caja manual aún montada; confirmar aplicación.",
    {
      donor: "a-rio",
      system: "Transmisión",
      image: "motor.svg",
      leadTime: "3 días hábiles",
    },
  ),
  row(
    "b-arranque",
    "other",
    "Motor de arranque",
    "buen_estado",
    65000,
    "Unidad completa del auto donante.",
    { donor: "b-accent", system: "Motor", image: "motor.svg" },
  ),
  row(
    "a-neblinero",
    "vendor",
    "Neblinero izquierdo",
    "nuevo",
    35000,
    "Pieza suelta nueva, sin vehículo donante.",
    {
      vehicle: { make: "Nissan", model: "Versa", year: 2018 },
      system: "Iluminación",
      image: "foco.svg",
    },
  ),
  row(
    "b-amortiguador",
    "other",
    "Amortiguador delantero",
    "con_detalles",
    29000,
    "Guardapolvo deteriorado; evaluar antes de instalar.",
    {
      vehicle: { make: "Suzuki", model: "Swift", year: 2015 },
      system: "Suspensión",
      image: "motor.svg",
    },
  ),
  row(
    "a-capo",
    "vendor",
    "Capó",
    "con_detalles",
    60000,
    "Pintura rayada; requiere repintado.",
    { donor: "a-yaris" },
  ),
  row(
    "b-capo",
    "other",
    "Capó",
    "nuevo",
    125000,
    "Panel nuevo de ejemplo, sin pintar.",
  ),
  row(
    "a-volante",
    "vendor",
    "Volante",
    "buen_estado",
    42000,
    "Incluye aro y cubierta; confirmar equipamiento.",
    { donor: "a-rio", system: "Interior", image: "motor.svg" },
  ),
  row(
    "b-ecu",
    "other",
    "ECU",
    "para_reparar",
    null,
    "Módulo sin diagnóstico; solo para reparación o repuestos.",
    { donor: "b-accent", system: "Electrónica", image: "motor.svg" },
  ),
  row(
    "a-asiento",
    "vendor",
    "Asiento delantero",
    "buen_estado",
    80000,
    "Tapiz de ejemplo en buen estado.",
    { donor: "a-yaris", system: "Interior" },
  ),
  row(
    "b-foco-2015",
    "other",
    "Foco trasero derecho",
    "buen_estado",
    32000,
    "Otro año para probar el filtro exacto.",
    {
      vehicle: { make: "Toyota", model: "Yaris", year: 2015 },
      system: "Iluminación",
      image: "foco.svg",
    },
  ),
  row(
    "a-vendido",
    "vendor",
    "Portalón vendido",
    "buen_estado",
    110000,
    "Ejemplo vendido: visible por enlace, fuera de la búsqueda.",
    { donor: "a-yaris", availability: "vendida" },
  ),
  row(
    "b-vendido",
    "other",
    "Espejo vendido",
    "con_detalles",
    12000,
    "Ejemplo vendido para revisar disponibilidad.",
    { availability: "vendida" },
  ),
  row(
    "a-borrador",
    "vendor",
    "Alternador en borrador",
    "nuevo",
    null,
    "Borrador privado para completar desde el celular.",
    { state: "borrador", system: "Motor", image: "motor.svg" },
  ),
  row(
    "b-borrador",
    "other",
    "Radiador en borrador",
    "en_desarme",
    null,
    "Borrador privado para practicar publicación.",
    { state: "borrador", system: "Motor", image: "motor.svg" },
  ),
  row(
    "a-pausado",
    "vendor",
    "Capó pausado",
    "con_detalles",
    48000,
    "Publicación pausada para practicar cambios de estado.",
    { state: "pausado" },
  ),
  row(
    "b-archivado",
    "other",
    "Parachoques archivado",
    "para_reparar",
    20000,
    "Ejemplo archivado para revisar el inventario privado.",
    { state: "archivado" },
  ),
];
export const mobileDemoId = (key) => demoId("mobile-demo-v1:" + key);

/** Only modify explicitly flagged demonstration accounts and their own records. */
export async function seedMobileDemoInventory(service, actors) {
  const stores = {};
  for (const owner of ["vendor", "other"]) {
    const actor = actors[owner];
    if (
      actor?.profile?.api_extra?.demo !== true ||
      actor.profile.auto_terms_version !== TERMS_VERSION
    )
      throw new Error("DEMO_FLAGGED_ACCOUNT_REQUIRED");
    const store = await service.owner(actor, undefined, true);
    if (store.auto_private?.demo !== true || store.auto_profile?.demo !== true)
      throw new Error("DEMO_FLAGGED_STORE_REQUIRED");
    stores[owner] = store.id;
  }
  // Check every deterministic ID before writing anything. Never take another owner's row.
  for (const [table, records] of [
    ["auto_donors", MOBILE_DEMO_DONORS],
    ["auto_parts", MOBILE_DEMO_PARTS],
  ])
    for (const item of records) {
      const prior = await service.one(
        `SELECT store_id FROM findi.${table} WHERE id=$1`,
        [mobileDemoId(item.key)],
      );
      if (prior && prior.store_id !== stores[item.owner])
        throw new Error("DEMO_RECORD_OWNER_MISMATCH");
    }
  for (const donor of MOBILE_DEMO_DONORS) {
    const id = mobileDemoId(donor.key),
      prior = await service.one(
        "SELECT revision FROM findi.auto_donors WHERE id=$1",
        [id],
      );
    await service.saveDonor(actors[donor.owner], {
      ...donor,
      id,
      revision: prior?.revision || 0,
      state: "publicado",
      internalCode: "DEMO-" + donor.key,
      notes: "DEMO: vehículo ficticio para pruebas; sin venta real.",
    });
  }
  for (const owner of ["vendor", "other"]) {
    const parts = [];
    for (const item of MOBILE_DEMO_PARTS.filter((p) => p.owner === owner)) {
      const id = mobileDemoId(item.key),
        prior = await service.one(
          "SELECT revision FROM findi.auto_parts WHERE id=$1",
          [id],
        );
      parts.push({
        ...item,
        id,
        revision: prior?.revision || 0,
        donorId: item.donor ? mobileDemoId(item.donor) : null,
        internalCode: "DEMO-" + item.key,
        description:
          "DEMO: pieza ficticia, sin venta real. " + item.description,
        confirmAvailability: true,
      });
    }
    await service.saveParts(actors[owner], parts);
  }
  await service.tx(async (c) => {
    for (const item of MOBILE_DEMO_PARTS) {
      const mediaId = mobileDemoId("photo:" + item.key),
        prior = await service.one(
          "SELECT owner_id,store_id FROM findi.auto_media WHERE id=$1",
          [mediaId],
          c,
        );
      if (
        prior &&
        (prior.owner_id !== actors[item.owner].uid ||
          prior.store_id !== stores[item.owner])
      )
        throw new Error("DEMO_MEDIA_OWNER_MISMATCH");
      const url = SITE + "/assets/demo-pieces/" + item.image;
      await c.query(
        `INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url) VALUES($1,$2,$3,'pieza',$4,false,$5,$5) ON CONFLICT(id) DO UPDATE SET url=EXCLUDED.url,thumbnail_url=EXCLUDED.thumbnail_url`,
        [
          mediaId,
          actors[item.owner].uid,
          stores[item.owner],
          mobileDemoId(item.key),
          url,
        ],
      );
    }
    for (const owner of ["vendor", "other"])
      await c.query(
        `UPDATE findi.stores SET auto_status='activo',public_phone=NULL,auto_profile=auto_profile||$2::jsonb,auto_revision=auto_revision+1 WHERE id=$1`,
        [
          stores[owner],
          JSON.stringify({
            demo: true,
            pickup:
              "DEMO: negocio e inventario ficticios para pruebas. Sin venta ni retiro real.",
            whatsapp: false,
            address: "",
            link: "",
            brands:
              owner === "vendor"
                ? ["Toyota", "Kia", "Nissan"]
                : ["Toyota", "Hyundai", "Suzuki"],
          }),
        ],
      );
  });
  return {
    pieces: MOBILE_DEMO_PARTS.length,
    available: MOBILE_DEMO_PARTS.filter(
      (p) => p.state === "publicado" && p.availability === "disponible",
    ).length,
    sold: 2,
    drafts: 2,
    paused: 1,
    archived: 1,
    donors: 4,
    stores: Object.values(stores),
  };
}
