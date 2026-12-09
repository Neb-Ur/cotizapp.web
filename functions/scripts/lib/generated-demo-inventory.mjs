import { demoId } from "./demo-inventory.mjs";
import { TERMS_VERSION } from "../../lib/automotive/domain.js";

export const GENERATED_DEMO_PROMPT = `Use case: product-mockup. Create one landscape 3:2 synthetic catalog photograph for a Chilean demonstration auto-parts marketplace. Subject: {subject}. Entire part visible, three-quarter angle on pale gray workshop tabletop, soft diffused daylight, detailed realistic materials, neutral uncluttered background. No people, brands, decorative extra parts, or OEM authenticity claims. Clearly legible small card in the lower right reading exactly "DEMO · IMAGEN GENERADA". Single distinct product, central composition suitable for marketplace cards.`;

const part = (
  key,
  owner,
  name,
  system,
  condition,
  price,
  vehicle,
  description,
  subject,
) => ({
  key,
  owner,
  name,
  system,
  condition,
  price,
  vehicle: { make: vehicle[0], model: vehicle[1], year: vehicle[2] },
  description,
  subject,
  file: `${key}.webp`,
});

export const GENERATED_DEMO_PARTS = [
  part(
    "compresor-ac",
    "vendor",
    "Compresor de aire acondicionado",
    "Motor",
    "buen_estado",
    95000,
    ["Toyota", "Yaris", 2014],
    "Compresor usado de ejemplo. Confirmar polea, conexiones y aplicación antes de instalar.",
    "one used automotive air conditioning compressor, silver aluminum body, dark grooved pulley, slight wear",
  ),
  part(
    "cremallera-direccion",
    "vendor",
    "Cremallera de dirección",
    "Suspensión",
    "con_detalles",
    85000,
    ["Kia", "Rio", 2016],
    "Guardapolvos con desgaste. Requiere revisión de holguras y sellos; no se ofrece como pieza diagnosticada.",
    "one used automotive steering rack assembly, long horizontal metal rack, black rubber bellows at both ends, silver cast housing, realistic moderate wear",
  ),
  part(
    "caliper-freno",
    "vendor",
    "Cáliper de freno delantero",
    "Frenos",
    "buen_estado",
    35000,
    ["Toyota", "Yaris", 2014],
    "Unidad usada de ejemplo. Confirmar lado y medidas del soporte con el negocio.",
    "one used automotive brake caliper, silver cast metal housing with subtle patina, dark rubber piston boot and mounting ears",
  ),
  part(
    "llanta-aleacion",
    "vendor",
    "Llanta de aleación aro 15",
    "Suspensión",
    "con_detalles",
    48000,
    ["Nissan", "Versa", 2018],
    "Rayas superficiales de borde. No incluye neumático; confirmar apernadura y desplazamiento.",
    "one used silver 15-inch five-spoke alloy car wheel rim, no tire, subtle curb scratches, no badge or brand",
  ),
  part(
    "cuerpo-aceleracion",
    "vendor",
    "Cuerpo de aceleración",
    "Motor",
    "buen_estado",
    62000,
    ["Hyundai", "Accent", 2017],
    "Cuerpo electrónico usado de ejemplo. Confirmar conector y calibración para el vehículo.",
    "one clean automotive throttle body, circular open air bore with brass butterfly valve inside, silver aluminum housing and black electrical actuator, used with mild wear",
  ),
  part(
    "bomba-agua",
    "vendor",
    "Bomba de agua",
    "Motor",
    "nuevo",
    28000,
    ["Suzuki", "Swift", 2015],
    "Repuesto nuevo de ejemplo, sin instalación. Confirmar forma y fijaciones.",
    "one new automotive water pump, clean silver cast aluminum housing, visible impeller and small hub, no packaging",
  ),
  part(
    "foco-trasero",
    "other",
    "Foco trasero derecho completo",
    "Iluminación",
    "buen_estado",
    42000,
    ["Toyota", "Yaris", 2015],
    "Conjunto de ejemplo con mica roja y transparente. Confirmar versión de carrocería.",
    "one used right rear automotive tail lamp assembly, red and clear plastic lenses and black backing, minor surface scratches",
  ),
  part(
    "filtro-aire",
    "other",
    "Filtro de aire de motor",
    "Motor",
    "nuevo",
    12000,
    ["Hyundai", "Accent", 2017],
    "Filtro nuevo de ejemplo. Comparar dimensiones con la caja del filtro.",
    "one new rectangular automotive engine air filter, orange polyurethane border and ivory pleated paper element",
  ),
  part(
    "disco-embrague",
    "other",
    "Disco de embrague",
    "Transmisión",
    "nuevo",
    45000,
    ["Kia", "Rio", 2016],
    "Disco nuevo de ejemplo; no incluye prensa ni rodamiento. Confirmar diámetro y estrías.",
    "one new automotive clutch friction disc, dark textured friction ring, silver central splined hub and visible coil springs, product alone",
  ),
  part(
    "alzavidrio-electrico",
    "other",
    "Alzavidrio eléctrico delantero",
    "Interior",
    "buen_estado",
    38000,
    ["Toyota", "Yaris", 2014],
    "Mecanismo con motor de ejemplo. Confirmar puerta, conectores y puntos de fijación.",
    "one used automotive power window regulator with black electric motor and silver scissor mechanism, visible cables and mounting rails, light wear",
  ),
  part(
    "tablero-instrumentos",
    "other",
    "Tablero de instrumentos",
    "Electrónica",
    "para_reparar",
    25000,
    ["Suzuki", "Swift", 2015],
    "Sin diagnóstico; solo para reparación o repuestos. Lecturas y compatibilidad no verificadas.",
    "one used automotive instrument cluster dashboard assembly, black housing with two round analog gauges, speedometer and tachometer needles at rest, unlit screens, no logos",
  ),
  part(
    "bomba-combustible",
    "other",
    "Módulo de bomba de combustible",
    "Motor",
    "en_desarme",
    null,
    ["Chevrolet", "Sail", 2018],
    "Módulo en proceso de preparación. Precio, conector y plazo por confirmar.",
    "one automotive in-tank fuel pump module, off-white plastic cylindrical basket, metal support rods and black top flange with connectors, visibly used, no fuel or fluids",
  ),
];

export const generatedDemoId = (key) =>
  demoId(`generated-demo-20261208:${key}`);

/** Append only: preserve the existing demo inventory, store settings and identities. */
export async function seedGeneratedDemoInventory(
  service,
  actors,
  upload,
  { apply = false, parts = GENERATED_DEMO_PARTS } = {},
) {
  const stores = {};
  for (const owner of ["vendor", "other"]) {
    const actor = actors[owner];
    const profile =
      actor &&
      (await service.one("SELECT * FROM findi.users WHERE id=$1", [actor.uid]));
    if (
      !actor?.verified ||
      actor.admin ||
      profile?.role !== "comprador" ||
      profile?.api_extra?.demo !== true ||
      profile.account_status !== "activo" ||
      profile.processing_blocked ||
      profile.auto_terms_version !== TERMS_VERSION
    )
      throw new Error("DEMO_FLAGGED_ACCOUNT_REQUIRED");
    const store = await service.owner(actor, undefined, true);
    if (
      store.auto_profile?.demo !== true ||
      store.auto_private?.demo !== true ||
      store.auto_status !== "activo"
    )
      throw new Error("DEMO_ACTIVE_FLAGGED_STORE_REQUIRED");
    stores[owner] = store.id;
  }
  const plan = [];
  // Validate the complete batch before any writes, including IDs from previous attempts.
  for (const item of parts) {
    const id = generatedDemoId(item.key),
      mediaId = generatedDemoId(`photo:${item.key}`);
    const prior = await service.one(
      "SELECT store_id,details FROM findi.auto_parts WHERE id=$1",
      [id],
    );
    if (
      prior &&
      (prior.store_id !== stores[item.owner] ||
        prior.details.internalCode !== `DEMO-GEN-${item.key}`)
    )
      throw new Error("DEMO_RECORD_OWNER_MISMATCH");
    const photo = await service.one(
      "SELECT owner_id,store_id,target_type,target_id,private FROM findi.auto_media WHERE id=$1",
      [mediaId],
    );
    if (
      photo &&
      (!prior ||
        photo.owner_id !== actors[item.owner].uid ||
        photo.store_id !== stores[item.owner] ||
        photo.target_type !== "pieza" ||
        photo.target_id !== id ||
        photo.private)
    )
      throw new Error("DEMO_MEDIA_OWNER_MISMATCH");
    plan.push({ ...item, id, mediaId, create: !prior, upload: !photo });
  }
  if (apply) {
    if (typeof upload !== "function")
      throw new Error("DEMO_IMAGE_UPLOADER_REQUIRED");
    for (const owner of ["vendor", "other"]) {
      const parts = plan
        .filter((p) => p.owner === owner && p.create)
        .map((p) => ({
          ...p,
          revision: 0,
          donorId: null,
          partNumber: p.partNumber || `DEMO-GEN-${p.key.toUpperCase()}`,
          internalCode: `DEMO-GEN-${p.key}`,
          state: p.state || "publicado",
          availability: p.availability || "disponible",
          description: `DEMO: pieza ficticia, sin venta ni retiro real. Foto sintética generada con IA; no acredita compatibilidad. ${p.description}`,
          leadTime:
            p.condition === "en_desarme"
              ? "Por confirmar"
              : "Coordinación ficticia de ejemplo",
        }));
      if (parts.length) await service.saveParts(actors[owner], parts);
    }
    for (const item of plan.filter((p) => p.upload))
      await upload(actors[item.owner], item);
  }
  return {
    applied: apply,
    pieces: plan.length,
    created: apply ? plan.filter((p) => p.create).length : 0,
    photosUploaded: apply ? plan.filter((p) => p.upload).length : 0,
    pendingPieces: apply ? 0 : plan.filter((p) => p.create).length,
    pendingPhotos: apply ? 0 : plan.filter((p) => p.upload).length,
    stores: Object.values(stores),
  };
}
