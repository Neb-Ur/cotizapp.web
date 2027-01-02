import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { AutoService } from "../lib/automotive/service.js";
import { MercadoPagoBilling } from "../lib/automotive/billing.js";
import { createAutoApp } from "../lib/automotive/http.js";
import {
  TERMS_VERSION,
  MAKES,
  partInput,
  quoteInput,
  responseInput,
  summarize,
} from "../lib/automotive/domain.js";
import { dispatchOutbox, maintenance } from "../lib/automotive/outbox.js";
import { AutoMedia } from "../lib/automotive/media.js";
import {
  applySchemaMigrations,
  HISTORICAL_MIGRATIONS,
} from "../scripts/lib/schema-migrations.mjs";

async function fixture(t, simple = true, prune = true, profile = true) {
  const db = new PGlite({extensions:{pg_trgm}});
  t.after(() => db.close());
  const query = async (sql, args) => {
    const result = await db.query(sql, args);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  };
  const migrationClient = {
    query: async (sql, args) =>
      args ? query(sql, args) : (await db.exec(sql)).at(-1),
  };
  await applySchemaMigrations(migrationClient, {
    migrations: [
      ...HISTORICAL_MIGRATIONS,
      "025-compact-schema.sql",
      "026-auto-parts-catalog.sql",
      "027-automotive-mvp.sql",
      "028-automotive-delivery-integrity.sql",
      ...(simple
        ? [
            "029-simple-piece-listings.sql",
            "030-self-service-stores.sql",
            ...(prune ? ["031-remove-retired-tables.sql"] : []),
            "032-piece-conditions.sql",
            "033-vehicle-model-reference.sql",
            "034-chile-vehicle-reference.sql",
            "035-curated-chile-models.sql",
            "036-piece-quantities.sql",
            ...(profile ? ["037-business-profile.sql"] : []),
            "038-seller-benefits.sql", ...(prune?["039-business.sql", "040-chilean-territories.sql", "041-admin-traffic.sql", "042-business-verification.sql", "043-search-exposure.sql", "044-customer-reviews.sql", "045-independent-donor-quota.sql", "046-review-author.sql", "047-pending-privacy.sql", "048-external-catalog.sql", "049-external-photos.sql", "050-catalog-sync.sql", "051-external-search.sql", "052-catalog-filters.sql", "053-store-rights.sql", "054-indexed-stores.sql", "055-index-review.sql", "056-current-price.sql", "057-advertising.sql", "058-advertising-access.sql", "059-seller-ads.sql"]:[]),
          ]
        : []),
    ],
  });
  let next = Promise.resolve();
  const pool = {
    query,
    connect: async () => {
      const previous = next;
      let unlock;
      next = new Promise((r) => (unlock = r));
      await previous;
      return { query, release: unlock };
    },
  };
  const service = new AutoService(pool, undefined, true, true);
  const actors = {};
  for (const [uid, role] of [
    ["buyer", "comprador"],
    ["vendor", "comprador"],
    ["other", "comprador"],
    ["admin", "admin"],
  ]) {
    await query(
      "INSERT INTO findi.users(id,role,name,email,auto_terms_version,auto_terms_at) VALUES($1,$2,$1,$3,$4,now())",
      [uid, role, `${uid}@example.test`, TERMS_VERSION],
    );
    actors[uid] = {
      uid,
      email: `${uid}@example.test`,
      verified: true,
      admin: role === "admin",
      profile: { auto_terms_version: TERMS_VERSION },
    };
  }
  for (const [sid, owner] of [
    ["store", "vendor"],
    ["store2", "other"],
  ])
    await query(
      "INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,public_phone,auto_status,auto_verified_at,auto_agreement_version,auto_profile) VALUES($1,$2,$1,'desarmaduria','Santiago','56912345678','activo',now(),$3,$4)",
      [
        sid,
        owner,
        TERMS_VERSION,
        { pickup: "Retiro coordinado", whatsapp: true, verificationMethod: "video" },
      ],
    );
  if (simple && prune) await seedApprovals(query);
  return { db, query, pool, service, actors };
}
async function seedApprovals(query) {
  await query(`INSERT INTO findi.store_reviews(id,store_id,method,code_hash,expires_at,status,reviewed_at,reviewed_by,used_at)
    SELECT gen_random_uuid(),id,'video',id,now(),'verificado',auto_verified_at,'admin',auto_verified_at
    FROM findi.stores WHERE id IN ('store','store2')`);
}
const piece = (extra = {}) => ({
  id: randomUUID(),
  revision: 0,
  donorId: null,
  name: "Foco izquierdo",
  system: "Iluminación",
  stock: 1,
  price: null,
  condition: "buen_estado",
  state: "publicado",
  availability: "disponible",
  confirmAvailability: true,
  vehicle: { make: "Toyota", model: "Yaris", year: 2014 },
  ...extra,
});
const quote = (stores = ["store", "store2"]) => ({
  id: randomUUID(),
  vehicle: { make: "Toyota", model: "Yaris", year: 2014 },
  contact: { name: "Comprador", phone: "56999999999", sharePhone: false },
  lines: [
    { id: randomUUID(), name: "Foco izquierdo", quantity: 1, photoIds: [] },
    { id: randomUUID(), name: "Radiador", quantity: 2, photoIds: [] },
  ],
  storeIds: stores,
});

test('free launch disables checkout and plan welcome even when billing is configured', async context => {
  const {pool, actors, query} = await fixture(context);
  const service = new AutoService(pool, {enabled: () => true});
  await query(`UPDATE findi.stores SET auto_private='{"planWelcomePending":true}' WHERE id='store'`);
  assert.equal((await service.account(actors.vendor)).showPlanWelcome, false);
  assert.deepEqual(service.sellerPlans().map(plan=>plan.id), ['gratis']);
  await assert.rejects(service.startSubscription(actors.vendor,'crecimiento'),{code:'BILLING_DISABLED'});
  const location = { latitude: -33.45, longitude: -70.66 };
  const {storeId} = await service.registerBusiness(actors.buyer, business({
    address: "Local de muestra 123", location, publicAddress: true,
  }));
  const published = await service.store(storeId);
  assert.equal(published.profile.address, "Local de muestra 123");
  assert.deepEqual(published.profile.location, location);
  assert.equal((await service.account(actors.buyer)).showPlanWelcome,false);
  const {sellerPlan,subscription} = await service.inventory(actors.buyer);
  assert.ok(!subscription);
  assert.deepEqual([sellerPlan.id,sellerPlan.activeLimit,sellerPlan.photoLimit,sellerPlan.featuredLimit,sellerPlan.statsDays],['gratis',100,1,0,7]);
});

test("Chilean vehicle reference excludes unverified global and seller-entered options without changing listings", async (t) => {
  const { db, query, service, actors } = await fixture(t);
  await service.saveParts(actors.vendor, [piece()]);
  const options = await service.vehicleOptions();
  assert.equal(options.length, 661);
  for (const make of MAKES)
    assert.ok(
      options.some((v) => v.make === make),
      make,
    );
  const mahindra = options
    .filter((v) => v.make === "Mahindra")
    .map((v) => v.model);
  for (const model of ["KUV100", "Scorpio", "XUV300", "XUV500"])
    assert.ok(mahindra.includes(model), model);
  assert.equal(mahindra.length, 4);
  for (const model of [
    "Bolero",
    "Thar",
    "XUV700",
    "XUV 7XO",
    "GENIO",
    "QUANTO",
    "Pik Up",
    "XUV 3XO",
  ])
    assert.ok(!mahindra.includes(model), model);
  assert.ok(!options.some((v) => v.make === "TOGG"));
  assert.ok(options.some((v) => v.make === "Maxus" && v.model === "T60"));
  assert.ok(options.some((v) => v.make === "Toyota" && v.model === "Tercel"));
  assert.equal(
    (
      await query(
        "SELECT chile_source FROM findi.auto_vehicle_models WHERE make='Mahindra' AND model='Thar'",
      )
    ).rows[0].chile_source,
    null,
  );
  await service.saveParts(actors.vendor, [
    piece({
      vehicle: {
        make: "Marca sin verificación",
        model: "Modelo importado",
        year: 2020,
      },
    }),
  ]);
  assert.ok(
    !(await service.vehicleOptions()).some(
      (v) => v.make === "Marca sin verificación",
    ),
  );
  await query(
    "INSERT INTO findi.auto_vehicle_models(make,model) VALUES('Mahindra','Modelo ingresado por vendedor')",
  );
  assert.ok(
    !(await service.vehicleOptions()).some(
      (v) => v.model === "Modelo ingresado por vendedor",
    ),
  );
  await query(
    "UPDATE findi.auto_vehicle_models SET model='Kuv100' WHERE make='Mahindra' AND model='KUV100'",
  );
  const before = await service.vehicleOptions();
  const inventory = (await query("SELECT * FROM findi.auto_parts ORDER BY id"))
    .rows;
  await db.exec(
    await readFile(
      new URL(
        "../../sql/findi/033-vehicle-model-reference.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.deepEqual(await service.vehicleOptions(), before);
  assert.deepEqual(
    (await query("SELECT * FROM findi.auto_parts ORDER BY id")).rows,
    inventory,
  );
});

test("curated model aliases find saved parts and donor cars while keeping brands, model families and exact years separate", async (t) => {
  const { service, actors } = await fixture(t);
  const donorId = randomUUID();
  await service.saveDonor(actors.vendor, {
    id: donorId,
    revision: 0,
    make: "Subaru",
    model: "FORESTER 7300",
    year: 2015,
    state: "publicado",
  });
  await service.saveParts(actors.vendor, [
    piece({
      donorId,
      vehicle: { make: "Subaru", model: "FORESTER 7300", year: 2015 },
    }),
    piece({ vehicle: { make: "Subaru", model: "OUTBACK 0585", year: 2015 } }),
    piece({ vehicle: { make: "Toyota", model: "FORESTER 7300", year: 2015 } }),
  ]);
  await service.saveParts(actors.other, [
    piece({ vehicle: { make: "Subaru", model: "FORESTER 7310", year: 2016 } }),
  ]);
  const family = await service.catalog({ make: "Subaru", model: "Forester" });
  assert.equal(family.items.length, 2);
  assert.equal(family.donors.length, 1);
  assert.equal(
    (await service.catalog({ make: "Subaru", model: "Forester", year: 2015 }))
      .items.length,
    1,
  );
  assert.equal(
    (await service.catalog({ make: "Subaru", model: "Outback" })).items.length,
    1,
  );
  assert.equal(
    (await service.donors({ make: "Subaru", model: "Forester", year: 2016 }))
      .length,
    0,
  );
  assert.ok(
    !(await service.vehicleModelAliases("Mahindra", "XUV300")).includes(
      "xuv500",
    ),
  );
  assert.ok(
    (await service.vehicleModelAliases("Mazda", "3")).includes("mazda3"),
  );
  assert.ok(
    (await service.vehicleModelAliases("BMW", "Serie 3")).includes("320i"),
  );
  assert.deepEqual(await service.vehicleModelAliases("", "Serie 3"), [
    "serie 3",
  ]);
});

test("generated demo expansion appends only flagged inventory and resumes without resetting edits or store settings", async (t) => {
  const { service, actors, query } = await fixture(t);
  const { GENERATED_DEMO_PARTS, generatedDemoId, seedGeneratedDemoInventory } =
    await import("../scripts/lib/generated-demo-inventory.mjs");
  let uploads = 0;
  const upload = async (actor, item) => {
    uploads++;
    const store = await service.owner(actor);
    await query(
      "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url) VALUES($1,$2,$3,'pieza',$4,false,$5,$5)",
      [
        item.mediaId,
        actor.uid,
        store.id,
        item.id,
        `https://images.example.test/${item.file}`,
      ],
    );
  };
  await assert.rejects(
    seedGeneratedDemoInventory(service, actors, upload, { apply: true }),
    /DEMO_FLAGGED_ACCOUNT_REQUIRED/,
  );
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    0,
  );
  for (const actor of [actors.vendor, actors.other])
    await query("UPDATE findi.users SET api_extra=$2 WHERE id=$1", [
      actor.uid,
      { demo: true },
    ]);
  await query(
    "UPDATE findi.stores SET auto_profile=auto_profile||'{\"demo\":true}',auto_private='{\"demo\":true}'",
  );
  const baseline = piece();
  await service.saveParts(actors.vendor, [baseline]);
  const storesBefore = (await query("SELECT * FROM findi.stores ORDER BY id"))
    .rows;
  const usersBefore = (await query("SELECT * FROM findi.users ORDER BY id"))
    .rows;
  const dry = await seedGeneratedDemoInventory(service, actors, upload);
  assert.equal(dry.pendingPieces, 12);
  assert.equal(uploads, 0);
  const first = await seedGeneratedDemoInventory(service, actors, upload, {
    apply: true,
  });
  assert.equal(first.created, 12);
  assert.equal(first.photosUploaded, 12);
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    13,
  );
  assert.deepEqual(
    (await query("SELECT * FROM findi.stores ORDER BY id")).rows,
    storesBefore,
  );
  assert.deepEqual(
    (await query("SELECT * FROM findi.users ORDER BY id")).rows,
    usersBefore,
  );
  assert.equal((await service.part(baseline.id)).name, baseline.name);
  for (const item of GENERATED_DEMO_PARTS) {
    const saved = await service.part(generatedDemoId(item.key));
    assert.ok(saved.details.description.startsWith("DEMO:"));
    assert.ok(saved.store.demo);
    assert.equal(saved.media.length, 1);
    assert.ok(saved.media[0].url.endsWith(item.file));
  }
  // Seller edits survive a rerun; missing images resume after a partial upload failure.
  await query("UPDATE findi.auto_parts SET price=12345 WHERE id=$1", [
    generatedDemoId(GENERATED_DEMO_PARTS[0].key),
  ]);
  await query("DELETE FROM findi.auto_media WHERE id=$1", [
    generatedDemoId(`photo:${GENERATED_DEMO_PARTS[1].key}`),
  ]);
  const retry = await seedGeneratedDemoInventory(service, actors, upload, {
    apply: true,
  });
  assert.equal(retry.created, 0);
  assert.equal(retry.photosUploaded, 1);
  assert.equal(
    (await service.part(generatedDemoId(GENERATED_DEMO_PARTS[0].key))).price,
    12345,
  );
  assert.equal(
    (await seedGeneratedDemoInventory(service, actors)).pendingPhotos,
    0,
  );
  assert.equal(new Set(GENERATED_DEMO_PARTS.map((p) => p.file)).size, 12);
});

test("generated demo expansion prevalidates all owners and media before creating any rows", async (t) => {
  const { service, actors, query } = await fixture(t);
  const { GENERATED_DEMO_PARTS, generatedDemoId, seedGeneratedDemoInventory } =
    await import("../scripts/lib/generated-demo-inventory.mjs");
  for (const actor of [actors.vendor, actors.other])
    await query("UPDATE findi.users SET api_extra=$2 WHERE id=$1", [
      actor.uid,
      { demo: true },
    ]);
  await query(
    "UPDATE findi.stores SET auto_profile=auto_profile||'{\"demo\":true}',auto_private='{\"demo\":true}'",
  );
  const item = GENERATED_DEMO_PARTS.at(-1);
  const collision = piece({ id: generatedDemoId(item.key) });
  await service.saveParts(actors.vendor, [collision]);
  await assert.rejects(
    seedGeneratedDemoInventory(service, actors, async () => {}, {
      apply: true,
    }),
    /DEMO_RECORD_OWNER_MISMATCH/,
  );
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    1,
  );
  await query("DELETE FROM findi.auto_parts WHERE id=$1", [collision.id]);
  await query(
    "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url) VALUES($1,'vendor','store','pieza',$2,false,'https://images.example.test/foreign.webp')",
    [generatedDemoId(`photo:${item.key}`), collision.id],
  );
  await assert.rejects(
    seedGeneratedDemoInventory(service, actors, async () => {}, {
      apply: true,
    }),
    /DEMO_MEDIA_OWNER_MISMATCH/,
  );
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    0,
  );
  await query("DELETE FROM findi.auto_media");
  await query(
    "UPDATE findi.stores SET auto_status='suspendido' WHERE id='store2'",
  );
  await assert.rejects(
    seedGeneratedDemoInventory(service, actors, async () => {}, {
      apply: true,
    }),
    { code: "STORE_SUSPENDED" },
  );
});

test("same demo product compares across both stores, all five conditions and publication states without duplicates", async (t) => {
  const { service, actors, query } = await fixture(t);
  const { seedGeneratedDemoInventory, generatedDemoId } =
    await import("../scripts/lib/generated-demo-inventory.mjs");
  const { COMPARISON_DEMO_PARTS: parts } =
    await import("../scripts/lib/comparison-demo-inventory.mjs");
  for (const actor of [actors.vendor, actors.other])
    await query("UPDATE findi.users SET api_extra=$2 WHERE id=$1", [
      actor.uid,
      { demo: true },
    ]);
  await query(
    "UPDATE findi.stores SET auto_profile=auto_profile||'{\"demo\":true}',auto_private='{\"demo\":true}'",
  );
  const upload = async (actor, item) => {
    const store = await service.owner(actor);
    await query(
      "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url) VALUES($1,$2,$3,'pieza',$4,false,$5,$5)",
      [
        item.mediaId,
        actor.uid,
        store.id,
        item.id,
        "https://images.example.test/compresor.webp",
      ],
    );
  };
  const result = await seedGeneratedDemoInventory(service, actors, upload, {
    apply: true,
    parts,
  });
  assert.equal(result.created, 18);
  assert.equal(result.photosUploaded, 18);
  const search = {
    q: "DEMO-COMP-2014",
    make: "Toyota",
    model: "Yaris",
    year: 2014,
  };
  const listed = (await service.catalog(search)).items;
  assert.equal(listed.length, 10);
  assert.equal(new Set(listed.map((p) => p.name)).size, 1);
  assert.equal(new Set(listed.map((p) => p.partNumber)).size, 1);
  for (const condition of [
    "nuevo",
    "buen_estado",
    "con_detalles",
    "en_desarme",
    "para_reparar",
  ]) {
    const pair = (await service.catalog({ ...search, condition })).items;
    assert.equal(pair.length, 2);
    assert.equal(new Set(pair.map((p) => p.store.id)).size, 2);
    assert.notEqual(pair[0].price, pair[1].price);
  }
  assert.equal(listed.filter((p) => p.price === null).length, 1);
  assert.equal(
    (await service.catalog({ ...search, minPrice: 1, maxPrice: 200000 })).items
      .length,
    9,
  );
  for (const item of parts) {
    if (item.state === "publicado") {
      const saved = await service.part(generatedDemoId(item.key));
      assert.equal(saved.availability, item.availability);
    } else {
      await assert.rejects(service.part(generatedDemoId(item.key)), {
        code: "PART_NOT_FOUND",
      });
    }
  }
  for (const owner of ["vendor", "other"]) {
    const inventory = await service.inventory(actors[owner]);
    assert.equal(inventory.parts.length, 9);
    assert.equal(
      inventory.parts.filter((p) => p.availability === "vendida").length,
      1,
    );
    assert.equal(new Set(inventory.parts.map((p) => p.state)).size, 4);
  }
  const retry = await seedGeneratedDemoInventory(service, actors, upload, {
    apply: true,
    parts,
  });
  assert.equal(retry.created, 0);
  assert.equal(retry.photosUploaded, 0);
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    18,
  );
});

test("KUV100 demo compares the same four pieces across stores and exact years with whole-car and detached-part photos", async (t) => {
  const { service, actors, query } = await fixture(t);
  const { seedGeneratedDemoInventory, generatedDemoId } =
    await import("../scripts/lib/generated-demo-inventory.mjs");
  const { KUV100_DEMO_PARTS: parts, KUV100_DEMO_YEARS: years } =
    await import("../scripts/lib/kuv100-demo-inventory.mjs");
  for (const actor of [actors.vendor, actors.other])
    await query("UPDATE findi.users SET api_extra=$2 WHERE id=$1", [
      actor.uid,
      { demo: true },
    ]);
  await query(
    "UPDATE findi.stores SET auto_profile=auto_profile||'{\"demo\":true}',auto_private='{\"demo\":true}'",
  );
  const upload = async (actor, item) => {
    const store = await service.owner(actor);
    await query(
      "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url) VALUES($1,$2,$3,'pieza',$4,false,$5,$5)",
      [
        item.mediaId,
        actor.uid,
        store.id,
        item.id,
        `https://images.example.test/${item.file}`,
      ],
    );
  };
  const result = await seedGeneratedDemoInventory(service, actors, upload, {
    apply: true,
    parts,
  });
  assert.equal(result.created, 24);
  assert.equal(result.photosUploaded, 24);
  assert.equal(new Set(parts.map((p) => p.condition)).size, 5);
  assert.equal(parts.filter((p) => p.imageKind === "donor-car").length, 4);
  for (const year of years) {
    const listed = (
      await service.catalog({ make: "Mahindra", model: "KUV100", year })
    ).items;
    assert.equal(listed.length, 8);
    assert.ok(listed.every((p) => p.vehicle.year === year));
    assert.equal(new Set(listed.map((p) => p.store.id)).size, 2);
    assert.equal(new Set(listed.map((p) => p.name)).size, 4);
    for (const name of new Set(listed.map((p) => p.name))) {
      const pair = listed.filter((p) => p.name === name);
      assert.equal(pair.length, 2);
      assert.equal(pair[0].partNumber, pair[1].partNumber);
      assert.notEqual(pair[0].store.id, pair[1].store.id);
    }
    const headlights = (
      await service.catalog({
        q: "foco",
        make: "Mahindra",
        model: "KUV100",
        year,
      })
    ).items;
    assert.equal(headlights.length, 2);
    assert.equal(
      headlights.filter((p) => p.media[0].url.includes(`donor-${year}`)).length,
      year === 2019 ? 0 : 1,
    );
    assert.equal(headlights.filter((p) => p.condition === "nuevo").length, 1);
  }
  for (const item of parts.filter((p) => p.imageKind === "donor-car")) {
    const saved = await service.part(generatedDemoId(item.key));
    assert.equal(saved.condition, "en_desarme");
    assert.ok(
      saved.details.description.includes(
        "La foto muestra el auto completo chocado",
      ),
    );
    assert.ok(
      saved.details.description.includes("No se vende el auto completo"),
    );
  }
  assert.equal(
    (await service.catalog({ make: "Mahindra", model: "KUV100", year: 2018 }))
      .items.length,
    0,
  );
  const priced = (
    await service.catalog({
      make: "Mahindra",
      model: "KUV100",
      minPrice: 1,
      maxPrice: 2000000,
    })
  ).items;
  assert.ok(priced.every((p) => p.price > 0));
  const retry = await seedGeneratedDemoInventory(service, actors, upload, {
    apply: true,
    parts,
  });
  assert.equal(retry.created, 0);
  assert.equal(retry.photosUploaded, 0);
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    24,
  );
});

test("inventory, standalone parts, drafts, fitment and ownership are enforced by SQL-backed services", async (t) => {
  const { service, actors, query } = await fixture(t);
  const donorId = randomUUID();
  await service.saveDonor(actors.vendor, {
    id: donorId,
    revision: 0,
    make: "Toyota",
    model: "Yaris",
    year: 2014,
    state: "publicado",
  });
  assert.equal((await service.donors())[0].internal_code, undefined);
  await service.saveDonor(actors.vendor, {
    id: randomUUID(),
    revision: 0,
    make: "",
    model: "",
    year: null,
    state: "borrador",
  });
  const p = piece({ donorId, price: 25000, partNumber: "ABC-123" }),
    standalone = piece({
      name: "Radiador",
      vehicle: { make: "toyota", model: "yáris", year: 2012 },
    });
  await service.saveParts(actors.vendor, [
    p,
    standalone,
    piece({ name: "", state: "borrador" }),
  ]);
  let found = await service.catalog({ q: "foco toyota", year: "2014" });
  assert.equal(found.items.length, 1);
  assert.equal(found.items[0].store.id, "store");
  assert.equal(found.items[0].donor.id, donorId);
  assert.equal(found.items[0].match, "referencia");
  found = await service.catalog({ q: "ABC123" });
  assert.equal(found.items.length, 1, "normalized OEM search");
  assert.equal(
    (
      await service.catalog({
        q: "radiador",
        make: "Toyota",
        model: "Yaris",
        year: "2012",
      })
    ).items[0].match,
    "referencia",
  );
  assert.equal(
    (await service.catalog({ sort: "price" })).items.at(-1).price,
    null,
    "A cotizar is never zero",
  );
  await assert.rejects(
    service.saveParts(actors.other, [{ ...p, revision: 1 }]),
    { code: "REVISION_CONFLICT" },
  );
  await assert.rejects(service.saveParts(actors.other, [piece({ donorId })]), {
    code: "DONOR_FORBIDDEN",
  });
  await assert.rejects(service.saveParts(actors.vendor, [p]), {
    code: "REVISION_CONFLICT",
  });
  await service.saveParts(actors.vendor, [
    { ...p, revision: 1, stock: 0, availability: "vendida" },
  ]);
  assert.equal((await service.catalog({ q: "foco" })).items.length, 0);
  assert.equal((await service.part(p.id)).availability, "vendida");
  await service.saveParts(actors.vendor, [
    piece({
      name: "Aplicaciones distintas",
      vehicle: { make: "Toyota", model: "Corolla", year: 2014 },
      applications: [{ make: "Kia", model: "Yaris", year: 2014 }],
    }),
  ]);
  assert.equal(
    (
      await service.catalog({
        q: "Aplicaciones distintas",
        make: "Toyota",
        model: "Yaris",
        year: "2014",
      })
    ).items.length,
    0,
    "fitment properties belong to one vehicle",
  );
  await query(
    "UPDATE findi.auto_parts SET confirmed_at=now()-interval '31 days' WHERE id=$1",
    [standalone.id],
  );
  assert.equal(
    (await service.part(standalone.id)).availability,
    "disponible",
    "availability does not invent a third condition with age",
  );
  assert.equal(
    (await service.catalog({ q: "radiador", year: "2014" })).items.length,
    0,
    "a reference year never expands to a compatibility range",
  );
  await service.saveDonor(actors.vendor, {
    id: donorId,
    revision: 1,
    make: "Toyota",
    model: "Yaris",
    year: 2014,
    state: "archivado",
    archiveParts: false,
  });
  await assert.rejects(service.part(p.id), { code: "PART_NOT_FOUND" });
  assert.equal(
    (await service.inventory(actors.vendor)).parts.find(
      (row) => row.id === p.id,
    ).state,
    "archivado",
  );
});

test("one multi-piece request supports private recipients, partial answers, immutable versions, close and idempotency", async (t) => {
  const { service, actors, query } = await fixture(t);
  const q = quote();
  await assert.rejects(
    service.sendQuote({ ...actors.buyer, verified: false }, q),
    { code: "EMAIL_UNVERIFIED" },
  );
  const sent = await service.sendQuote(actors.buyer, q);
  assert.equal(sent.recipients, 2);
  assert.equal((await service.sendQuote(actors.buyer, q)).repeated, true);
  await assert.rejects(
    service.sendQuote(actors.buyer, {
      ...q,
      vehicle: { ...q.vehicle, model: "Corolla" },
    }),
    { code: "QUOTE_ALREADY_SENT" },
  );
  assert.equal((await query("SELECT * FROM findi.auto_quotes")).rows.length, 1);
  assert.equal(
    (await query("SELECT * FROM findi.auto_recipients")).rows.length,
    2,
  );
  assert.equal((await query("SELECT * FROM findi.auto_outbox")).rows.length, 2);
  const received = (await service.inbox(actors.vendor))[0];
  const detail = await service.received(actors.vendor, received.id);
  assert.equal(
    detail.contact.phone,
    "",
    "unshared phone never reaches a seller",
  );
  assert.equal("recipients" in detail, false);
  await assert.rejects(service.quote(actors.other, q.id), {
    code: "QUOTE_NOT_FOUND",
  });
  await assert.rejects(service.received(actors.other, received.id), {
    code: "STORE_FORBIDDEN",
  });
  const response = {
    revision: 0,
    validHours: 48,
    notes: "Retiro",
    pickup: "Local",
    lines: q.lines.map((l, i) => ({
      lineId: l.id,
      state: i === 0 ? "disponible" : "no_disponible",
      price: i === 0 ? 20000 : null,
      quantity: i === 0 ? 1 : 0,
      condition: "buen_estado",
      fitment: "confirmada",
      leadTime: "Hoy",
      notes: "",
      photoIds: [],
    })),
  };
  await service.respond(actors.vendor, received.id, response, true);
  assert.equal(
    (await service.quote(actors.buyer, q.id)).recipients[0].current,
    null,
    "draft is seller-private",
  );
  await service.respond(actors.vendor, received.id, response);
  let result = await service.quote(actors.buyer, q.id);
  let answer = result.recipients.find((r) => r.store_id === "store").current;
  assert.equal(answer.summary.complete, false);
  assert.equal(answer.summary.covered, 1);
  assert.equal(answer.summary.total, 20000);
  await assert.rejects(service.respond(actors.vendor, received.id, response), {
    code: "REVISION_CONFLICT",
  });
  const full = {
    ...response,
    revision: 1,
    lines: response.lines.map((l, i) => ({
      ...l,
      state: "disponible",
      quantity: q.lines[i].quantity,
      price: 20000,
      fitment: i === 0 ? "confirmada" : "por_confirmar",
    })),
  };
  await service.respond(actors.vendor, received.id, full);
  result = await service.quote(actors.buyer, q.id);
  const recipient = result.recipients.find((r) => r.store_id === "store");
  assert.equal(recipient.history.length, 2);
  assert.equal(recipient.history[1].data.lines[1].state, "no_disponible");
  assert.equal(
    recipient.current.summary.complete,
    false,
    "unconfirmed fitment is not full coverage",
  );
  await query(
    "UPDATE findi.auto_responses SET expires_at=now()-interval '1 minute' WHERE id=$1",
    [recipient.current.id],
  );
  assert.equal(
    (await service.quote(actors.buyer, q.id)).recipients.find(
      (r) => r.store_id === "store",
    ).current.summary.valid,
    false,
  );
  await service.closeQuote(actors.buyer, q.id, { state: "cerrada" });
  await assert.rejects(
    service.respond(actors.vendor, received.id, { ...full, revision: 2 }),
    { code: "QUOTE_CLOSED" },
  );
});

test("historical private attachments stay restricted and retired quote notifications are canceled", async (t) => {
  const { service, actors, query } = await fixture(t);
  const q = quote(["store"]);
  const photoId = randomUUID();
  await query(
    "INSERT INTO findi.auto_media(id,owner_id,target_type,target_id,private,content) VALUES($1,'buyer','solicitud',$2,true,$3)",
    [photoId, q.id, Buffer.from("private-fixture")],
  );
  q.lines[0].photoIds = [photoId];
  await service.sendQuote(actors.buyer, q);
  const media = new AutoMedia(service);
  assert.equal(
    (await media.privateImage(actors.vendor, photoId)).toString(),
    "private-fixture",
  );
  await assert.rejects(media.privateImage(actors.other, photoId), {
    code: "MEDIA_FORBIDDEN",
  });
  assert.deepEqual(await dispatchOutbox(service), { sent: 0, failed: 0 });
  const pending = await query(
    "SELECT state FROM findi.auto_outbox WHERE payload ? 'quoteId'",
  );
  assert.deepEqual(
    pending.rows.map((row) => row.state),
    ["cancelado"],
  );
  await query(
    "UPDATE findi.auto_quotes SET expires_at=now()-interval '1 day' WHERE id=$1",
    [q.id],
  );
  await maintenance(service);
  assert.equal((await service.listQuotes(actors.buyer))[0].state, "vencida");
});

test("HTTP rejects anonymous writes, forged tokens, buyer admin escalation and retired endpoints", async (t) => {
  const { service, query } = await fixture(t);
  const app = createAutoApp(service, async (token) => {
    if (token === "unverified") return {uid:"admin",email:"admin@example.test",email_verified:false};
    if (token === "changed") return {uid:"admin",email:"other@example.test",email_verified:true};
    if (!["buyer", "vendor", "other", "admin"].includes(token))
      throw new Error("invalid");
    return { uid: token, email: `${token}@example.test`, email_verified: true };
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const config = (await (await fetch(base + "/api/auto/config")).json()).data;
  assert.deepEqual(config.makes, [
    ...new Set(config.vehicles.map((v) => v.make)),
  ]);
  assert.deepEqual(config.sellerPlans, [
    {
      id: "gratis",
      branchLimit: 1,
      name: "Gratis",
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
      id: "crecimiento",
      branchLimit: 3,
      name: "Crecimiento",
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
      id: "profesional",
      branchLimit: 5,
      name: "Profesional",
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
  ]);
  assert.ok(!config.makes.includes("TOGG"));
  assert.equal(config.vehicles.filter((v) => v.make === "Mahindra").length, 4);
  await query("SET ROLE findi_backend");
  try {
    assert.equal((await fetch(base + "/api/health")).status, 200);
  } finally {
    await query("RESET ROLE");
  }
  for (const [method, path, token, status] of [
    ["PUT", "/api/auto/inventory/parts", "", 401],
    ["POST", "/api/auto/reports", "", 401],
    ["POST", "/api/auto/account/verify-email", "", 401],
    ["POST", "/api/auto/account/correct-email", "", 410],
    ["POST", "/api/auto/account/correct-email", "buyer", 410],
    ["GET", "/api/auto/quotes", "buyer", 410],
    ["POST", "/api/auto/quotes", "buyer", 410],
    ["POST", "/api/auto/inbox/example/response", "vendor", 410],
    ["GET", "/api/auto/admin/quotes/example", "admin", 410],
    ["PUT", "/api/auto/media/solicitud/example/example", "buyer", 410],
    ["GET", "/api/auto/admin/verifications", "buyer", 403],
    ["POST", "/api/auto/admin/verifications", "buyer", 403],
    ["GET", "/api/auto/admin/profile-images/store", "buyer", 403],
    ["GET", "/api/auto/inventory/verification", "", 401],
    ["GET", "/api/auto/admin/verifications", "admin", 200],
    ["GET", "/api/auto/admin", "buyer", 403],
    ["GET", "/api/auto/admin", "unverified", 403],
    ["GET", "/api/auto/admin", "changed", 403],
    ["GET", "/api/auto/admin", "admin", 200],
    ["GET", "/api/auto/account", "forged", 401],
    ["POST", "/api/maestros/buyer/proyectos", "buyer", 410],
  ]) {
    const r = await fetch(base + path, {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    assert.equal(r.status, status, `${method} ${path}`);
  }
  const report = await fetch(base + "/api/auto/reports", {
    method: "POST",
    headers: {
      Authorization: "Bearer buyer",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      resource: "/piezas/fixture",
      message: "Reporte de prueba SQL local",
    }),
  });
  assert.equal(report.status, 200);
  assert.equal((await report.json()).data.received, true);
  const savedReport = (
    await query(
      "SELECT reporter_id,data FROM findi.auto_reports WHERE reporter_id='buyer'",
    )
  ).rows[0];
  assert.equal(savedReport.data.message, "Reporte de prueba SQL local");
  const response = await fetch(base + "/api/auto/catalog");
  assert.equal(response.status, 200);
  assert.ok(Array.isArray((await response.json()).data.items));
});

test("input boundaries reject invalid money, cross-request lines and misleading complete totals", () => {
  assert.throws(() => partInput(piece({ price: 0 })), {
    code: "FIELDS_REQUIRED",
  });
  assert.throws(() => quoteInput({ ...quote(), storeIds: [] }), {
    code: "FIELDS_REQUIRED",
  });
  const lines = [{ id: randomUUID(), data: { quantity: 2 } }];
  assert.throws(
    () =>
      responseInput(
        { lines: [{ lineId: randomUUID(), state: "no_disponible" }] },
        lines,
      ),
    { code: "FIELDS_REQUIRED" },
  );
  const data = {
    lines: [
      {
        lineId: lines[0].id,
        state: "disponible",
        quantity: 1,
        price: 1000,
        fitment: "confirmada",
      },
    ],
    extraCostsPending: false,
  };
  assert.deepEqual(
    summarize({ data, expires_at: new Date(Date.now() + 60000) }, lines),
    { valid: true, total: 1000, covered: 0, totalLines: 1, complete: false },
  );
});

test("selected sellers cannot read competitors response photos and account export only includes current MVP data", async (t) => {
  const { service, actors, query } = await fixture(t);
  const q = quote();
  await service.sendQuote(actors.buyer, q);
  const received = (await service.inbox(actors.vendor))[0];
  const photoId = randomUUID();
  await query(
    "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,content) VALUES($1,'vendor','store','respuesta',$2,true,$3)",
    [photoId, received.id, Buffer.from("seller-only")],
  );
  const media = new AutoMedia(service);
  assert.equal(
    Buffer.from(await media.privateImage(actors.buyer, photoId)).toString(),
    "seller-only",
  );
  await assert.rejects(media.privateImage(actors.other, photoId), {
    code: "MEDIA_FORBIDDEN",
  });
  const exported = await service.export(actors.other);
  assert.equal(exported.account.uid, actors.other.uid);
  assert.equal("applications" in exported, false);
  assert.deepEqual(exported.quotes, []);
  assert.ok(exported.inventory);
});

test("simple listings stay independent across sellers and filters use one exact vehicle, condition, location and priced ranges", async (t) => {
  const { service, actors, query } = await fixture(t);
  await query("UPDATE findi.stores SET commune='Maipú' WHERE id='store2'");
  const good = piece({ name: "Portalón", price: 120000, usage: "Refaccionada" });
  const damaged = piece({
    name: "Portalón",
    condition: "con_detalles",
    description: "Abolladura esquina inferior",
    price: 80000,
  });
  const repair = piece({
    name: "Portalón",
    condition: "para_reparar",
    description: "Reparar bisagras",
    price: null,
  });
  await service.saveParts(actors.vendor, [good, repair]);
  await service.saveParts(actors.other, [damaged]);
  assert.equal((await service.part(good.id)).details.usage, "Refaccionada");
  assert.equal((await service.part(damaged.id)).details.usage, "");
  assert.throws(() => partInput(piece({usage:"unknown"})), {code:"FIELDS_REQUIRED"});
  assert.equal(
    (
      await service.catalog({
        q: "portalon",
        make: "TOYOTA",
        model: "yáris",
        year: 2014,
      })
    ).items.length,
    3,
  );
  assert.deepEqual(
    (
      await service.catalog({
        condition: "con_detalles",
        commune: "Maipú",
        minPrice: "70000",
        maxPrice: "90000",
      })
    ).items.map((p) => p.id),
    [damaged.id],
  );
  assert.deepEqual(
    (await service.catalog({ q: "portalon", sort: "price" })).items.map(
      (p) => p.price,
    ),
    [80000, 120000, null],
  );
  assert.deepEqual(
    (await service.catalog({ q: "portalon", sort: "price_desc" })).items.map(
      (p) => p.price,
    ),
    [120000, 80000, null],
  );
  assert.equal(
    (await service.catalog({ q: "portalon", minPrice: "0" })).items.length,
    2,
    "A cotizar is excluded even at zero minimum",
  );
  assert.equal(
    (await service.catalog({ q: "portalon", year: "2015" })).items.length,
    0,
  );
  for (const filters of [
    { year: "abc" },
    { condition: "usado" },
    { minPrice: "-1" },
    { maxPrice: "Infinity" },
    { minPrice: "90000", maxPrice: "80000" },
    { commune: "No existe" },
  ])
    await assert.rejects(service.catalog(filters), { code: "FIELDS_REQUIRED" });
  await assert.rejects(
    service.saveParts(actors.vendor, [piece({ condition: "con_detalles" })]),
    { code: "FIELDS_REQUIRED" },
  );
  await assert.rejects(
    service.saveParts(actors.vendor, [piece({ vehicle: {} })]),
    { code: "FIELDS_REQUIRED" },
  );
  await service.saveParts(actors.other, [
    { ...damaged, revision: 1, availability: "vendida" },
  ]);
  assert.equal((await service.catalog({ q: "portalon" })).items.length, 2);
  assert.equal((await service.part(damaged.id)).availability, "vendida");
  await service.saveParts(actors.other, [
    { ...damaged, revision: 2, availability: "disponible" },
  ]);
  assert.equal((await service.catalog({ q: "portalon" })).items.length, 3);
  const car = piece({
    vehicle: { make: " toyota ", model: "YÁRIS", year: 2014 },
  });
  await service.saveParts(actors.vendor, [car]);
  assert.deepEqual((await service.part(car.id)).vehicle, {
    make: "Toyota",
    model: "Yaris",
    year: 2014,
  });
  await query("SET ROLE findi_backend");
  assert.ok(
    (await service.vehicleOptions()).some(
      (v) => v.make === "Toyota" && v.model === "Yaris",
    ),
  );
  await query("RESET ROLE");
});

test("simplification migration preserves legacy facts, photos and distinct listings without inferring compatibility or good condition", async (t) => {
  const { query, db } = await fixture(t, false);
  const donor = randomUUID(),
    first = randomUUID(),
    second = randomUUID();
  await query(
    "INSERT INTO findi.auto_donors(id,store_id,make,model,year) VALUES($1,'store','Toyota','Yaris',2014)",
    [donor],
  );
  await query(
    "INSERT INTO findi.auto_parts(id,store_id,donor_id,name,system,price,stock,condition,availability,applications,description) VALUES($1,'store',$2,'Portalón','Carrocería',80000,4,'usado','desmontar',$3,'Detalle original')",
    [
      first,
      donor,
      JSON.stringify([
        { make: "Toyota", model: "Corolla", year: 2010, yearTo: 2018 },
      ]),
    ],
  );
  await query(
    "INSERT INTO findi.auto_parts(id,store_id,name,system,price,stock,condition,availability,applications) VALUES($1,'store2','Portalón','Carrocería',40000,0,'para_reparar','agotada',$2)",
    [
      second,
      JSON.stringify([
        { make: "Toyota", model: "Yaris", year: 2012, yearTo: 2016 },
      ]),
    ],
  );
  const client = {
    query: async (sql, args) =>
      args ? query(sql, args) : (await db.exec(sql)).at(-1),
  };
  await applySchemaMigrations(client, {
    migrations: ["029-simple-piece-listings.sql"],
  });
  const rows = (
    await query("SELECT * FROM findi.auto_parts ORDER BY price DESC")
  ).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, first);
  assert.equal(rows[0].vehicle_year, 2014);
  assert.equal(rows[0].condition, "con_detalles");
  assert.equal(rows[0].availability, "disponible");
  assert.equal(rows[0].details.legacyStock, 4);
  assert.equal(rows[0].details.legacyCondition, "usado");
  assert.equal(rows[0].applications[0].yearTo, 2018);
  assert.equal(rows[1].id, second);
  assert.equal(rows[1].vehicle_year, 2012);
  assert.equal(rows[1].availability, "vendida");
  assert.ok(rows[1].details.description);
  assert.deepEqual(
    (
      await applySchemaMigrations(client, {
        migrations: ["029-simple-piece-listings.sql"],
      })
    ).applied,
    [],
  );
  await assert.rejects(
    query("UPDATE findi.auto_parts SET stock=2 WHERE id=$1", [first]),
  );
});

test("demo inventory refuses production and is reproducible without duplicate listings", async (t) => {
  const { assertDemoTarget, seedDemoInventory } =
    await import("../scripts/lib/demo-inventory.mjs");
  const production = "postgresql://test:example@ep-production.neon.tech/db";
  const env = {
    NEON_BRANCH: "rfc-auto-validation-demo-test",
    DATABASE_URL: "postgresql://test:example@ep-demo.neon.tech/db",
    AUTO_VALIDATION_HOST: "ep-demo.neon.tech",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  };
  assert.doesNotThrow(() => assertDemoTarget(env, production));
  assert.throws(
    () => assertDemoTarget({ ...env, NEON_BRANCH: "production" }, production),
    /DEMO_BRANCH_REQUIRED/,
  );
  assert.throws(
    () =>
      assertDemoTarget(
        {
          ...env,
          DATABASE_URL: production,
          AUTO_VALIDATION_HOST: "ep-production.neon.tech",
        },
        production,
      ),
    /DEMO_PRODUCTION_TARGET_REJECTED/,
  );
  assert.throws(
    () =>
      assertDemoTarget({ ...env, FIREBASE_AUTH_EMULATOR_HOST: "" }, production),
    /DEMO_AUTH_EMULATOR_REQUIRED/,
  );
  const { service, actors, query } = await fixture(t);
  const first = await seedDemoInventory(service, {
    vendor: actors.vendor,
    other: actors.other,
  });
  const second = await seedDemoInventory(service, {
    vendor: actors.vendor,
    other: actors.other,
  });
  assert.deepEqual(first, second);
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    15,
  );
  const catalog = await service.catalog();
  assert.equal(catalog.items.length, 13);
  assert.equal(
    (
      await service.catalog({
        q: "portalon",
        make: "Toyota",
        model: "Yaris",
        year: 2014,
      })
    ).items.length,
    3,
  );
  assert.ok(
    catalog.items.every(
      (p) => p.details.description.startsWith("DEMO:") && !p.store.phone,
    ),
  );
  assert.equal((await service.donors()).length, 4);
});

const business = (extra = {}) => ({
  name: "Tienda de prueba",
  type: "repuestera",
  responsibleName: "Responsable de prueba",
  responsibleRut: "12.345.678-5",
  address: "Calle de prueba 123",
  location: {latitude:-33.45,longitude:-70.66},
  city: "Santiago",
  commune: "Santiago",
  phone: "+56 9 1234 5678",
  link: "https://example.test/tienda",
  agreed: true,
  authority: true,
  ...extra,
});
import { photo, reviews, requestReview, decide } from "../lib/automotive/verification.js";
import sharp from "sharp";
import { ratings, submitRating, changeRating } from '../lib/automotive/customer-reviews.js';

test('customer ratings protect evidence, moderate publication and resolve owner appeals',async context=>{
  const {service,actors:{admin,buyer,vendor,other}}=await fixture(context);
  const photo=(await sharp({create:{width:200,height:160,channels:3,background:'red'}}).jpeg().toBuffer()).toString('base64');
  const input={authorName:'Daniela R.',photo,store:'store',stars:4,body:'La pieza llegó a tiempo y en buen estado.',experience:'Compra',confirmed:true};
  const visible=()=>ratings(service,'public',{store:'store'});
  await assert.rejects(submitRating(service,buyer,{...input,authorName:' '}));
  await assert.rejects(submitRating(service,buyer,{...input,photo:'invalid'}));
  await assert.rejects(submitRating(service,vendor,input));
  const {id}=await submitRating(service,buyer,input);
  await assert.rejects(submitRating(service,buyer,input));
  assert.equal((await visible()).total,0);
  assert.ok((await ratings(service,'admin',{},admin)).items[0].photo);
  await assert.rejects(changeRating(service,buyer,id,{action:'approve'},true));
  await changeRating(service,admin,id,{action:'approve',publishPhoto:true},true);
  assert.equal((await visible()).items[0].photo,null);
  const appeal={action:'appeal',reason:'La pieza corresponde a otro negocio.'};
  await assert.rejects(changeRating(service,other,id,appeal));
  await changeRating(service,vendor,id,appeal);
  assert.equal((await ratings(service,'admin',{},admin)).items[0].appeal,appeal.reason);
  assert.equal((await visible()).items[0].appeal,undefined);
  assert.equal(Number((await visible()).average),4);
  assert.equal((await service.stores()).find(store=>store.id==='store').rating.average,4);
  await changeRating(service,admin,id,{action:'hide',reason:'Negocio equivocado.'},true);
  assert.equal((await visible()).total,0);
  assert.equal((await ratings(service,'seller',{},vendor)).items[0].decision,'Negocio equivocado.');
  const plain=await submitRating(service,buyer,{...input,photo:undefined,consent:true});
  await changeRating(service,admin,plain.id,{action:'approve',publishPhoto:true},true);
  const [review]=(await visible()).items;
  assert.equal(review.author_name,'Daniela R.');
  assert.equal(review.photo,null);
  assert.equal(review.author_id,undefined);
});
async function storePhotos(service, owner) {
  const data=await sharp({create:{width:640,height:480,channels:3,background:'white'}}).png().toBuffer();
  for(const k of ['portada','adicional','logo']) await photo(service,owner,k,randomUUID(),data,'image/png');
  return data;
}
async function approve(service,actors,owner=actors.buyer) {
  assert.ok((await reviews(service,owner)).ready);
  const request=await requestReview(service,owner,{method:'video'});
  assert.match(request.code,/^TRV-\d{6}$/);
  await requestReview(service,owner,{id:request.id,action:'sent'});
  const received={...request,action:'revision',senderChecked:true,receivedAt:new Date().toISOString()};
  await assert.rejects(decide(service,owner,received),{code:'ADMIN_REQUIRED'});
  await assert.rejects(decide(service,actors.admin,{...received,code:'wrong'}));
  await decide(service,actors.admin,received);
  const decision={id:request.id,action:'verificado',notes:'private123'};
  await assert.rejects(decide(service,actors.admin,decision));
  await decide(service,actors.admin,{...decision,checks:Array(7).fill(true)});
  await assert.rejects(decide(service,actors.admin,received));
  assert.ok(!JSON.stringify(await reviews(service,owner)).includes('private123'));
}
test("a timestamp without an approved review cannot grant the badge or substitute email confirmation", async t => {
  const {service, actors, query} = await fixture(t);
  const part = piece();
  await service.saveParts(actors.vendor, [part]);
  await query("DELETE FROM findi.store_reviews WHERE store_id='store'");
  assert.equal((await service.inventory(actors.vendor)).store.verified, false);
  assert.ok(!(await service.stores()).some(s => s.id === 'store'));
  await assert.rejects(service.part(part.id), {code:'PART_NOT_FOUND'});
  await query("UPDATE findi.stores SET auto_email_verified_at=now() WHERE id='store'");
  const other = piece({price: 9990});
  await service.saveParts(actors.other, [other]);
  const pending = piece({price: 1000});
  await service.saveParts(actors.vendor,[pending]);
  const seller = (await service.part(part.id)).store;
  assert.equal(seller.verified, false);
  assert.equal(seller.verifiedAt, null);
  assert.equal(seller.profile.verificationMethod, undefined);
  assert.deepEqual((await service.stores()).map(s => s.verified), [true, false]);
  assert.deepEqual((await service.catalog({})).items.map(p=>p.store.verified),[true,false,false]);
  assert.equal((await service.catalog({sort:'price'})).items[0].id,pending.id);
  await service.saveParts(actors.vendor,[piece({state:'borrador'})]);
});

test("expiry retains timely evidence, replacement invalidates the old code and alerts clear on receipt", async t => {
  const {service, actors, query} = await fixture(t);
  const a = actors.buyer;
  await service.registerBusiness(a, business());
  assert.ok((await reviews(service,a)).ready);
  assert.equal((await reviews(service,a)).verificationStatus, 'sin_verificar');
  const expire = async r => {
    await requestReview(service,a,{id:r.id, action:'sent'});
    await query(`UPDATE findi.store_reviews SET created_at=now()-interval '25 hours',
      submitted_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id=$1`, [r.id]);
    await maintenance(service);
    assert.equal((await reviews(service,a)).verificationStatus, 'expirado');
    return {...r,action:'revision',senderChecked:true,receivedAt:new Date(Date.now()-7200000).toISOString()};
  };
  const old = await expire(await requestReview(service,a,{method:'video'}));
  await query("UPDATE findi.store_reviews SET created_at=now()-interval '50 hours' WHERE id=$1", [old.id]);
  const next = await requestReview(service,a,{method:'video'});
  await assert.rejects(decide(service,actors.admin,old));
  const receipt = await expire(next);
  const overview = await service.adminOverview(actors.admin);
  assert.equal(overview.submissionAlerts, 1);
  const entry = overview.stores.find(s => s.lastReview?.code === next.code);
  assert.equal(entry.lastReview.status, 'expirado');
  assert.equal(entry.verificationStatus, 'expirado');
  assert.ok(!overview.stores.some(s => s.lastReview?.code === old.code));
  await assert.rejects(service.adminOverview(a));
  await assert.rejects(decide(service,actors.admin,{...receipt,receivedAt:new Date().toISOString()}));
  await decide(service,actors.admin,receipt);
  assert.equal((await service.adminOverview(actors.admin)).submissionAlerts,0);
  assert.equal((await reviews(service,a)).verificationStatus,'revision');
});

test("manual verification covers other businesses, expiry, refusal and identity changes",async t=>{
 const {service,actors,query}=await fixture(t);
 const a=actors.buyer;
 const {storeId}=await service.registerBusiness(a,business({type:'otros'}));
 const data=await storePhotos(service,a);
 for(const kind of ['fachada','interior'])
   await assert.rejects(photo(service,a,kind,randomUUID(),data,'image/png'), /WhatsApp/);
 await photo(service,a,'avatar',randomUUID(),data,'image/png');
 assert.ok((await service.account(a)).avatar);
 assert.equal((await service.inventory(a)).store.profile.gallery.length,3);
 assert.equal((await service.store(storeId)).profile.gallery, undefined);
 const donorId=randomUUID();
 await service.saveDonor(a,{id:donorId,state:'publicado',make:'Toyota',model:'Yaris',year:2018});
 assert.equal((await service.donor(donorId)).store.verified,false);
 const initial=await requestReview(service,a,{method:'visita'});
 await query("UPDATE findi.store_reviews SET expires_at=now()-interval '1 second' WHERE id=$1",[initial.id]);
 assert.equal((await reviews(service,a)).items[0].status,'expirado');
 {
   const action='rechazado';
   const r=await requestReview(service,a,{method:'videollamada'});
   assert.notEqual(r.code,initial.code);
   await assert.rejects(requestReview(service,a,{id:initial.id,action:'sent'}));
   await decide(service,actors.admin,{...r,action:'revision',senderChecked:true,receivedAt:new Date().toISOString()});
   await query("UPDATE findi.store_reviews SET expires_at=now()-interval '1 second' WHERE id=$1",[r.id]);
   await assert.rejects(decide(service,actors.admin,{id:r.id,action}));
   await decide(service,actors.admin,{id:r.id,action,reason:'Revisar fachada'});
   assert.equal((await service.store(storeId)).verified,false);
 }
 await approve(service,actors);
 assert.equal((await service.store(storeId)).type,'otros');
 await photo(service,a,'adicional',randomUUID(),data,'image/png');
 assert.equal((await service.store(storeId)).verified,true);
 for(let n=0;n<6;n++) await photo(service,a,'adicional',randomUUID(),data,'image/png');
 await assert.rejects(photo(service,a,'adicional',randomUUID(),data,'image/png'));
 await photo(service,a,'logo',randomUUID(),data,'image/png');
 assert.equal((await service.store(storeId)).profile.gallery.length,10);
 const old=(await service.inventory(a)).store;
 await service.saveProfile(a,{...business({type:'repuestera'}),revision:old.revision});
 const next=(await service.inventory(a)).store;
 assert.equal(next.name,old.name);
 assert.equal(next.private.pendingIdentity.type,'repuestera');
 assert.equal((await service.store(storeId)).verified,false);
 await approve(service,actors);
 assert.equal((await service.store(storeId)).type,'repuestera');
});
test("self-service registration activates only verified email, protects personal data and cannot bypass admin blocks", async (t) => {
  const { service, actors, query } = await fixture(t);
  const unverified = { ...actors.buyer, verified: false };
  const created = await service.registerBusiness(unverified, business());
  assert.equal(created.status, "pendiente_activacion");
  assert.equal((await service.account(unverified)).showPlanWelcome, false);
  await assert.rejects(service.acknowledgePlans(unverified), {code: "EMAIL_UNVERIFIED"});
  assert.equal(
    (await service.account(unverified)).store.auto_status,
    "pendiente_activacion",
  );
  assert.ok(!(await service.stores()).some((s) => s.id === created.storeId));
  await assert.rejects(service.saveParts(unverified, [piece()]), {
    code: "EMAIL_UNVERIFIED",
  });
  assert.equal(
    (await service.registerBusiness(unverified, business())).storeId,
    created.storeId,
  );
  assert.equal(
    (await service.account(actors.buyer)).store.auto_status,
    "activo",
  );
  assert.equal((await service.account(actors.buyer)).showPlanWelcome, true);
  await service.acknowledgePlans(actors.buyer);
  assert.equal((await service.account(actors.buyer)).showPlanWelcome, false);
  assert.equal((await service.store(created.storeId)).verified,false);
  const first = piece();
  await service.saveParts(actors.buyer,[first]);
  assert.equal((await service.part(first.id)).store.verified,false);
  await service.saveParts(actors.buyer,[piece({state:'borrador'})]);
  await approve(service,actors);
  assert.equal((await service.part(first.id)).store.verified,true);
  const publicStore = await service.store(created.storeId);
  assert.equal(publicStore.emailVerified, true);
  assert.equal(
    publicStore.verified,
    true,
    "manual verification grants certification",
  );
  assert.equal(publicStore.profile.link, "https://example.test/tienda");
  assert.ok(!JSON.stringify(publicStore).includes("12345678-5"));
  assert.ok(!JSON.stringify(publicStore).includes("Responsable de prueba"));
  const admin = (await service.adminOverview(actors.admin)).stores.find(
    (s) => s.id === created.storeId,
  );
  assert.equal(admin.auto_responsible_rut, "12345678-5");
  assert.equal(admin.auto_responsible_name, "Responsable de prueba");
  const part = piece();
  await service.saveParts(actors.buyer, [part]);
  await assert.rejects(
    service.adminStore(actors.buyer, created.storeId, {
      state: "suspendido",
      reason: "Fraude",
    }),
    { code: "ADMIN_REQUIRED" },
  );
  await service.adminStore(actors.admin, created.storeId, {
    state: "suspendido",
    reason: "Reporte de posible estafa",
  });
  assert.equal(
    (await service.account(actors.buyer)).store.auto_status,
    "suspendido",
  );
  await service.registerBusiness(actors.buyer, business());
  assert.equal(
    (await service.account(actors.buyer)).store.auto_status,
    "suspendido",
    "repeat registration and login cannot unblock",
  );
  assert.ok(!(await service.stores()).some((s) => s.id === created.storeId));
  await assert.rejects(service.part(part.id), { code: "PART_NOT_FOUND" });
  await assert.rejects(
    service.saveProfile(actors.buyer, { status: "activo", revision: 1 }),
    { code: "STORE_SUSPENDED" },
  );
  await service.adminStore(actors.admin, created.storeId, {
    state: "activo",
    reason: "Problema resuelto",
  });
  assert.equal((await service.part(part.id)).store.verified,false);
  await approve(service,actors);
  assert.equal((await service.part(part.id)).store.id, created.storeId);
  assert.equal(
    (
      await query(
        "SELECT count(*)::int AS n FROM findi.stores WHERE owner_id=$1",
        [actors.buyer.uid],
      )
    ).rows[0].n,
    1,
  );
});
test("business validation rejects invalid RUT, unsafe links, changed registration and duplicate responsible identities", async (t) => {
  const { rut, businessInput } = await import("../lib/automotive/domain.js");
  assert.equal(businessInput(business()).publicAddress, false);
  assert.equal(businessInput(business({publicAddress: "true"})).publicAddress, false);
  assert.equal(businessInput(business({publicAddress: true, location: null})).publicAddress, true);
  assert.equal(rut("12.345.678-5"), "12345678-5");
  assert.equal(rut("10.000.013-K"), "10000013-K");
  assert.throws(() => rut("12.345.678-9"), { code: "FIELDS_REQUIRED" });
  assert.throws(
    () => businessInput(business({ link: "javascript:alert(1)" })),
    { code: "FIELDS_REQUIRED" },
  );
  const { service, actors, query } = await fixture(t);
  await service.registerBusiness(actors.buyer, business());
  await assert.rejects(
    service.registerBusiness(actors.buyer, business({ name: "Otra" })),
    { code: "OWNER_HAS_STORE" },
  );
  await query(
    "INSERT INTO findi.users(id,role,name,email,auto_terms_version) VALUES('duplicate','comprador','Another','other2@example.test',$1)",
    [TERMS_VERSION],
  );
  const duplicate = {
    ...actors.buyer,
    uid: "duplicate",
    email: "other2@example.test",
  };
  await assert.rejects(service.registerBusiness(duplicate, business()), {
    code: "RESPONSIBLE_EXISTS",
  });
});
test("blocking before email verification survives verification and admins can release into pending email", async (t) => {
  const { service, actors } = await fixture(t);
  const created = await service.registerBusiness(
    { ...actors.buyer, verified: false },
    business(),
  );
  await service.adminStore(actors.admin, created.storeId, {
    state: "suspendido",
    reason: "Revisar",
  });
  await assert.rejects(
    service.adminStore(actors.admin, created.storeId, {
      state: "activo",
      reason: "Habilitar",
    }),
    { code: "FIELDS_REQUIRED" },
  );
  assert.equal(
    (await service.account(actors.buyer)).store.auto_status,
    "suspendido",
  );
  await service.adminStore(actors.admin, created.storeId, {
    state: "pendiente_activacion",
    reason: "Permitir verificación",
  });
  assert.equal(
    (await service.account(actors.buyer)).store.auto_status,
    "activo",
  );
});

test("an owner can finish a legacy pending store without losing inventory or obtaining another store", async (t) => {
  const { service, actors, query } = await fixture(t);
  const original = piece();
  await service.saveParts(actors.vendor, [original]);
  await query(
    "UPDATE findi.stores SET auto_status='pendiente_activacion',auto_verified_at=NULL,auto_email_verified_at=NULL WHERE id='store'",
  );
  const upgraded = await service.registerBusiness(actors.vendor, business());
  assert.equal(upgraded.storeId, "store");
  assert.equal(upgraded.status, "activo");
  assert.equal((await service.part(original.id)).store.verified,false);
  await approve(service,actors,actors.vendor);
  assert.equal((await service.part(original.id)).store.id, "store");
  assert.equal(
    (await service.account(actors.vendor)).store.auto_registration_method,
    "self_service",
  );
});

test("retired-table cleanup rolls back unexpected dependencies, preserves MVP records and leaves backend operations working", async (t) => {
  const { service, query, db, actors } = await fixture(t, true, false);
  // This phase exercises the historical schema before store_reviews exists.
  service.approved = () => "s.auto_verified_at IS NOT NULL";
  const p = piece();
  await service.saveParts(actors.vendor, [p]);
  const q = quote();
  await service.sendQuote(actors.buyer, q);
  await service.notice(
    service.pool,
    "obsolete-invitation",
    "retired@example.test",
    "Retired",
    { kind: "invitation", invitationId: randomUUID() },
  );
  const names = [
    "users",
    "stores",
    "auto_donors",
    "auto_parts",
    "auto_vehicle_models",
    "auto_quotes",
    "auto_quote_lines",
    "auto_recipients",
    "auto_responses",
    "auto_media",
    "auto_outbox",
    "auto_audit",
    "auto_reports",
    "auto_events",
  ].sort();
  const snapshot = async () =>
    Object.fromEntries(
      await Promise.all(
        names.map(async (name) => [
          name,
          (
            await query(
              `SELECT to_jsonb(t) AS data FROM findi.${name} t ORDER BY to_jsonb(t)::text`,
            )
          ).rows.map((r) => r.data),
        ]),
      ),
    );
  const before = await snapshot();
  const client = {
    query: async (sql, args) =>
      args ? query(sql, args) : (await db.exec(sql)).at(-1),
  };
  await query(
    "ALTER TABLE findi.auto_events ADD COLUMN unexpected_reference text REFERENCES findi.products(id)",
  );
  await assert.rejects(
    applySchemaMigrations(client, {
      migrations: ["031-remove-retired-tables.sql"],
    }),
    /depend|constraint/i,
  );
  assert.equal(
    (
      await query(
        "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='findi'",
      )
    ).rows[0].n,
    73,
  );
  assert.ok(
    (await query("SELECT 1 FROM pg_trigger WHERE tgname='sync_store_location'"))
      .rows.length,
  );
  assert.equal(
    (
      await query(
        "SELECT state FROM findi.auto_outbox WHERE event_key='obsolete-invitation'",
      )
    ).rows[0].state,
    "pendiente",
  );
  assert.equal(
    (
      await query(
        "SELECT count(*)::int AS n FROM public.findi_schema_migrations WHERE version='031-remove-retired-tables.sql'",
      )
    ).rows[0].n,
    0,
  );
  await query("ALTER TABLE findi.auto_events DROP COLUMN unexpected_reference");
  await applySchemaMigrations(client, {
    migrations: ["031-remove-retired-tables.sql"],
  });
  const after = await snapshot();
  before.auto_outbox.find((r) => r.event_key === "obsolete-invitation").state =
    "cancelado";
  assert.deepEqual(after, before);
  assert.deepEqual(
    (
      await query(
        "SELECT tablename FROM pg_tables WHERE schemaname='findi' ORDER BY tablename",
      )
    ).rows.map((r) => r.tablename),
    names,
  );
  assert.deepEqual(
    (
      await applySchemaMigrations(client, {
        migrations: ["031-remove-retired-tables.sql"],
      })
    ).applied,
    [],
  );
  await applySchemaMigrations(client,{migrations:["039-business.sql", "040-chilean-territories.sql", "041-admin-traffic.sql", "042-business-verification.sql", "043-search-exposure.sql", "044-customer-reviews.sql", "045-independent-donor-quota.sql", "046-review-author.sql", "047-pending-privacy.sql", "048-external-catalog.sql", "049-external-photos.sql", "050-catalog-sync.sql", "051-external-search.sql", "052-catalog-filters.sql", "053-store-rights.sql", "054-indexed-stores.sql", "055-index-review.sql", "056-current-price.sql", "057-advertising.sql", "058-advertising-access.sql", "059-seller-ads.sql"]});
  delete service.approved;
  await seedApprovals(query);
  await query("SET ROLE findi_backend");
  try {
    assert.equal((await service.part(p.id)).id, p.id);
    assert.equal((await service.export(actors.buyer)).quotes[0].id, q.id);
    const actor = {
      uid: "after-cleanup",
      email: "after-cleanup@example.test",
      verified: true,
      admin: false,
      profile: {},
    };
    await service.register(actor, { name: "Cuenta posterior", accepted: true });
    const store = await service.registerBusiness(actor, business());
    assert.equal(store.status, "activo");
    await maintenance(service);
    const sent = [];
    await dispatchOutbox(service, {
      send: async (m) => {
        sent.push(m.to);
        return "local-fixture";
      },
    });
    assert.ok(!sent.includes("retired@example.test"));
  } finally {
    await query("RESET ROLE");
  }
});

test("cleanup planning waits for deployment and checks the exact healthy production release", async () => {
  const {
    automotiveMigrationPlan,
    assertCleanupRelease,
    RETIRED_TABLES_MIGRATION,
  } = await import("../scripts/lib/automotive-migrations.mjs");
  assert.ok(
    !automotiveMigrationPlan([], []).includes(RETIRED_TABLES_MIGRATION),
  );
  assert.ok(
    automotiveMigrationPlan([], [], true).includes(RETIRED_TABLES_MIGRATION),
  );
  assert.ok(
    automotiveMigrationPlan([], [RETIRED_TABLES_MIGRATION]).includes(
      RETIRED_TABLES_MIGRATION,
    ),
  );
  const release = "a".repeat(40);
  assertCleanupRelease(release, { ok: true, data: { status: "ok", release } });
  for (const [expected, health] of [
    [undefined, null],
    [release, { ok: true, data: { status: "ok", release: "b".repeat(40) } }],
    [release, { ok: false, data: { status: "ok", release } }],
    [release, { ok: true, data: { status: "unavailable", release } }],
  ]) {
    assert.throws(
      () => assertCleanupRelease(expected, health),
      /REQUIRES_DEPLOYED_RELEASE/,
    );
  }
});

test("mobile demo inventory stays scoped, covers five conditions and repeated pieces, and can be replayed without duplicates", async (t) => {
  const { service, actors, query } = await fixture(t);
  const { seedMobileDemoInventory, MOBILE_DEMO_PARTS, mobileDemoId } =
    await import("../scripts/lib/mobile-demo-inventory.mjs");
  await assert.rejects(
    seedMobileDemoInventory(service, {
      vendor: actors.vendor,
      other: actors.other,
    }),
    /DEMO_FLAGGED_ACCOUNT_REQUIRED/,
  );
  for (const a of [actors.vendor, actors.other]) {
    await query("UPDATE findi.users SET api_extra=$2 WHERE id=$1", [
      a.uid,
      { demo: true },
    ]);
    a.profile.api_extra = { demo: true };
  }
  await query(
    "UPDATE findi.stores SET auto_profile=auto_profile||'{\"demo\":true}',auto_private='{\"demo\":true}',auto_status='pausado'",
  );
  const first = await seedMobileDemoInventory(service, {
    vendor: actors.vendor,
    other: actors.other,
  });
  assert.equal(first.pieces, 32);
  assert.equal(first.available, 26);
  const repeated = (
    await service.catalog({
      q: "portalon",
      make: "Toyota",
      model: "Yaris",
      year: 2014,
    })
  ).items;
  assert.equal(repeated.length, 4);
  assert.equal(new Set(repeated.map((p) => p.store.id)).size, 2);
  for (const condition of [
    "nuevo",
    "buen_estado",
    "con_detalles",
    "en_desarme",
    "para_reparar",
  ]) {
    const results = (await service.catalog({ condition })).items;
    assert.ok(results.length > 0);
    assert.ok(results.every((p) => p.condition === condition));
    assert.ok(results.every((p) => p.store.demo && p.media.length === 1));
  }
  assert.equal((await service.account(actors.vendor)).demo, true);
  const sold = MOBILE_DEMO_PARTS.find((p) => p.availability === "vendida");
  assert.equal(
    (await service.part(mobileDemoId(sold.key))).availability,
    "vendida",
  );
  for (const state of ["borrador", "pausado", "archivado"]) {
    const hidden = MOBILE_DEMO_PARTS.find((p) => p.state === state);
    await assert.rejects(service.part(mobileDemoId(hidden.key)), {
      code: "PART_NOT_FOUND",
    });
  }
  assert.equal(
    (await service.catalog({ commune: "Vitacura" })).items.length,
    0,
  );
  await seedMobileDemoInventory(service, {
    vendor: actors.vendor,
    other: actors.other,
  });
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_parts")).rows[0].n,
    32,
  );
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_media")).rows[0].n,
    32,
  );
  assert.equal(
    (await query("SELECT count(*)::int AS n FROM findi.auto_donors")).rows[0].n,
    4,
  );
  const foreign = mobileDemoId("a-portalon");
  await assert.rejects(query("UPDATE findi.auto_parts SET store_id='store2',donor_id=NULL WHERE id=$1",[foreign]),{code:'23503'});
  await query("DELETE FROM findi.auto_part_offers WHERE part_id=$1",[foreign]);
  await query(
    "UPDATE findi.auto_parts SET store_id='store2',donor_id=NULL WHERE id=$1",
    [foreign],
  );
  await assert.rejects(
    seedMobileDemoInventory(service, {
      vendor: actors.vendor,
      other: actors.other,
    }),
    /DEMO_RECORD_OWNER_MISMATCH/,
  );
});

test("new and in-dismantling conditions round-trip through SQL, filters and response validation", async (t) => {
  const { service, actors } = await fixture(t);
  await service.saveParts(actors.vendor, [
    piece({ condition: "nuevo", description: "" }),
    piece({ condition: "en_desarme", description: "Desmontaje en 48 horas" }),
  ]);
  assert.equal(
    (await service.catalog({ condition: "nuevo" })).items[0].condition,
    "nuevo",
  );
  assert.equal(
    (await service.catalog({ condition: "en_desarme" })).items[0].condition,
    "en_desarme",
  );
  const lines = [{ id: randomUUID(), data: { quantity: 1 } }];
  const line = {
    lineId: lines[0].id,
    state: "disponible",
    quantity: 1,
    price: 12000,
    condition: "nuevo",
    fitment: "confirmada",
    leadTime: "1 día",
    notes: "",
  };
  assert.equal(
    responseInput({ lines: [line] }, lines).lines[0].condition,
    "nuevo",
  );
  assert.throws(
    () =>
      responseInput({ lines: [{ ...line, condition: "en_desarme" }] }, lines),
    { code: "FIELDS_REQUIRED" },
  );
  assert.throws(
    () => partInput(piece({ condition: "en_desarme", description: "" })),
    { code: "FIELDS_REQUIRED" },
  );
});

test("demo pages stay out of the sitemap and commercial markup while real listings keep their SEO", async (t) => {
  const { service, query, actors } = await fixture(t);
  const { publicPages } = await import("../lib/automotive/pages.js");
  await query(
    "UPDATE findi.stores SET auto_profile=auto_profile||'{\"demo\":true}' WHERE id='store'",
  );
  const demo = piece({ name: "Portalón DEMO", price: 40000 }),
    real = piece({ name: "Pieza real", price: 50000 });
  await service.saveParts(actors.vendor, [demo]);
  await service.saveParts(actors.other, [real]);
  const app = createAutoApp(service, async () => {
    throw Error("No login required");
  });
  app.use(publicPages(service));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = "http://127.0.0.1:" + server.address().port;
  const termsPage = await (await fetch(base + "/terminos-condiciones")).text();
  assert.match(termsPage, /El catálogo de repuestos automotrices es público/);
  assert.doesNotMatch(termsPage, /piloto privado/);
  const sitemap = await (await fetch(base + "/sitemap.xml")).text();
  assert.ok(!sitemap.includes(demo.id));
  assert.ok(sitemap.includes(real.id));
  const d = await fetch(base + "/piezas/" + demo.id + "/portalon-demo");
  assert.match(d.headers.get("x-robots-tag") || "", /noindex/);
  assert.ok(!(await d.text()).includes("application/ld+json"));
  const r = await fetch(base + "/piezas/" + real.id + "/pieza-real");
  assert.ok(!(r.headers.get("x-robots-tag") || "").includes("noindex"));
  assert.ok((await r.text()).includes("application/ld+json"));
});

test("quantity, VIN, strict batch validation and cascading deletion preserve ownership and unrelated inventory", async (t) => {
  const { service, actors, query } = await fixture(t);
  const donorId = randomUUID();
  const vin = "JH4KA8260MC000001";
  await service.saveDonor(actors.vendor, {
    id: donorId,
    make: "Toyota",
    model: "Yaris",
    year: 2014,
    state: "publicado",
    vin,
  });
  const linked = piece({ donorId, stock: 3, vin });
  const loose = piece({ stock: 4 });
  await service.saveParts(actors.vendor, [linked, loose]);
  assert.equal(
    (await service.inventory(actors.vendor)).donors[0].details.vin,
    vin,
  );
  assert.equal((await service.part(linked.id)).stock, 3);
  assert.equal(
    (await service.inventory(actors.vendor)).parts.find(
      (p) => p.id === linked.id,
    ).details.vin,
    vin,
  );
  for (const stock of [0, -1, 1.5, 100000])
    assert.throws(() => partInput(piece({ stock })), {
      code: "FIELDS_REQUIRED",
    });
  assert.throws(() => partInput(piece({ vin: "INVALID" })), {
    code: "FIELDS_REQUIRED",
  });
  const complete = piece({ price: 30000 }),
    incomplete = piece({ price: null });
  await assert.rejects(
    service.saveParts(actors.vendor, [complete, incomplete], true),
    { code: "FIELDS_REQUIRED" },
  );
  assert.equal(
    (await query("SELECT id FROM findi.auto_parts WHERE id=$1", [complete.id]))
      .rows.length,
    0,
  );
  await assert.rejects(
    service.deleteInventory(actors.other, "auto", donorId, 1),
    { code: "INVENTORY_NOT_FOUND" },
  );
  await assert.rejects(
    service.deleteInventory(actors.vendor, "auto", donorId, 0),
    { code: "REVISION_CONFLICT" },
  );
  const mediaId = randomUUID();
  await query(
    "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,storage_path,thumbnail_path) VALUES($1,'vendor','store','pieza',$2,false,'https://example.test/photo','main-path','thumb-path')",
    [mediaId, linked.id],
  );
  const result = await service.deleteInventory(
    actors.vendor,
    "auto",
    donorId,
    1,
  );
  assert.equal(result.piecesRemoved, 1);
  assert.equal(
    (await query("SELECT id FROM findi.auto_media WHERE id=$1", [mediaId])).rows
      .length,
    0,
  );
  assert.equal(
    (
      await query(
        "SELECT id FROM findi.auto_outbox WHERE event_key='cleanup:main-path'",
      )
    ).rows.length,
    1,
  );
  assert.equal((await service.inventory(actors.vendor)).parts.length, 1);
  assert.equal((await service.part(loose.id)).stock, 4);
  await service.deleteInventory(actors.vendor, "pieza", loose.id, 1);
  assert.equal((await service.inventory(actors.vendor)).parts.length, 0);
});

test("owners update editable business fields and phone immediately while private addresses remain private", async (t) => {
  const { service, actors, query } = await fixture(t);
  const registered = await service.registerBusiness(actors.buyer, business({name:"Repuestos del Sur",commune:"Maipú",address:"Avenida de prueba 456"}));
  const before = (await service.inventory(actors.buyer)).store;
  const payload = {
    revision: before.revision,
    name: "Repuestos del Sur",
    type: "desarmaduria",
    city: "Santiago",
    commune: "Maipú",
    address: "Avenida de prueba 456",
    publicAddress: false,
    phone: "+56 9 8765 4321",
    whatsapp: true,
    link: "example.test/nuevo",
    status: "activo",
    hours: "No publicar",
    brands: ["No publicar"],
    pickup: "No publicar",
  };
  await service.saveProfile(actors.buyer, payload);
  const inventory = (await service.inventory(actors.buyer)).store;
  assert.equal(inventory.phone, "56987654321");
  assert.equal(inventory.email, actors.buyer.email);
  assert.equal(inventory.city, "Santiago");
  assert.equal(inventory.commune, "Maipú");
  assert.equal(inventory.name, "Repuestos del Sur");
  assert.equal(inventory.private.address, "Avenida de prueba 456");
  assert.equal(inventory.private.pendingPhone, undefined);
  await approve(service,actors);
  inventory.revision=(await service.inventory(actors.buyer)).store.revision;
  const published = await service.store(registered.storeId);
  assert.equal(published.phone, "56987654321");
  assert.equal(published.profile.whatsapp, true);
  assert.equal(published.profile.link, "https://example.test/nuevo");
  assert.equal(published.profile.address, "");
  assert.ok(!JSON.stringify(published).includes("Avenida de prueba 456"));
  assert.equal(published.profile.hours, payload.hours);
  for (const key of ["brands", "pickup"])
    assert.equal(published.profile[key], undefined);
  assert.ok(!Object.hasOwn(published, "email"));
  await assert.rejects(service.saveProfile(actors.buyer, payload), {
    code: "FIELDS_REQUIRED",
  });
  for (const invalid of [
    { phone: "" },
    { city: "" },
    { commune: "No existe" },
    { address: "" },
    { link: "javascript:alert(1)" },
  ]) {
    await assert.rejects(
      service.saveProfile(actors.buyer, {
        ...payload,
        revision: inventory.revision,
        ...invalid,
      }),
    );
  }
  await service.saveProfile(actors.buyer, {
    ...payload,
    revision: inventory.revision,
    publicAddress: undefined,
  });
  assert.equal(
    (await service.store(registered.storeId)).profile.address,
    "",
    "An omitted visibility flag preserves the private address",
  );
  const nextRevision = (await service.inventory(actors.buyer)).store.revision;
  await service.saveProfile(actors.buyer, {
    ...payload,
    revision: nextRevision,
    publicAddress: true,
  });
  assert.equal(
    (await service.store(registered.storeId)).profile.address,
    "Avenida de prueba 456",
  );
  assert.equal(
    (
      await query("SELECT public_phone FROM findi.stores WHERE id=$1", [
        registered.storeId,
      ])
    ).rows[0].public_phone,
    "56987654321",
  );
});

test("business profile migration applies previously requested phone changes once and preserves unrelated data", async (t) => {
  const { query, db } = await fixture(t, true, true, false);
  await query(
    "UPDATE findi.stores SET auto_private=$1,auto_profile=$2 WHERE id='store'",
    [
      { pendingPhone: "56932303343", address: "Dirección privada", demo: true },
      {
        hours: "Horario",
        pickup: "Retiro",
        brands: ["Toyota"],
        demo: true,
        whatsapp: true,
      },
    ],
  );
  const c = {
    query: async (sql, args) =>
      args ? query(sql, args) : (await db.exec(sql)).at(-1),
  };
  const result = await applySchemaMigrations(c, {
    migrations: ["037-business-profile.sql"],
  });
  assert.deepEqual(result.applied, ["037-business-profile.sql"]);
  const row = (await query("SELECT * FROM findi.stores WHERE id='store'"))
    .rows[0];
  assert.equal(row.public_phone, "56932303343");
  assert.deepEqual(row.auto_private, {
    address: "Dirección privada",
    demo: true,
  });
  assert.deepEqual(row.auto_profile, { demo: true, whatsapp: true });
  assert.deepEqual(
    (
      await applySchemaMigrations(c, {
        migrations: ["037-business-profile.sql"],
      })
    ).applied,
    [],
  );
});

test("a shared reference vehicle creates multiple standalone pieces with quantities and optional data but no donor", async (t) => {
  const { service, actors, query } = await fixture(t);
  const vehicle = {
    make: "Toyota",
    model: "Yaris",
    year: 2018,
    engine: "1.5",
    version: "Sport",
    transmission: "Manual",
  };
  const vin = "JH4KA8260MC000001";
  const parts = [
    piece({
      name: "Alternador",
      vehicle,
      vin,
      stock: 2,
      price: 45000,
      donorId: null,
    }),
    piece({
      name: "Radiador",
      vehicle,
      vin,
      stock: 3,
      price: null,
      donorId: null,
    }),
  ];
  await service.saveParts(actors.vendor, parts);
  const inventory = await service.inventory(actors.vendor);
  assert.equal(inventory.donors.length, 0);
  assert.equal(inventory.parts.length, 2);
  for (const row of inventory.parts) {
    assert.equal(row.donor_id, null);
    assert.equal(row.vehicle_make, "Toyota");
    assert.equal(row.vehicle_year, 2018);
    assert.equal(row.details.vin, vin);
    assert.equal(row.details.vehicleEngine, "1.5");
    assert.equal(row.details.vehicleVersion, "Sport");
    assert.equal(row.details.vehicleTransmission, "Manual");
  }
  const saved = inventory.parts.find((p) => p.id === parts[0].id);
  await service.saveParts(actors.vendor, [
    {
      ...parts[0],
      revision: saved.revision,
      vehicle: { make: "Toyota", model: "Yaris", year: 2018 },
    },
  ]);
  assert.equal(
    (
      await query("SELECT details FROM findi.auto_parts WHERE id=$1", [
        saved.id,
      ])
    ).rows[0].details.vehicleEngine,
    "1.5",
  );
  const valid = piece({ vehicle, donorId: null }),
    invalid = piece({
      vehicle,
      donorId: null,
      condition: "para_reparar",
      description: "",
    });
  await assert.rejects(service.saveParts(actors.vendor, [valid, invalid]), {
    code: "FIELDS_REQUIRED",
  });
  assert.equal(
    (await query("SELECT id FROM findi.auto_parts WHERE id=$1", [valid.id]))
      .rows.length,
    0,
  );
});

test("business GPS coordinates persist privately, publish only with consent, and reject invalid points", async (t) => {
  const { service, actors } = await fixture(t);
  const point = { latitude: -33.51012345, longitude: -70.75098765 };
  const created = await service.registerBusiness(
    actors.buyer,
    business({ address: "Calle local 123", location: point, publicAddress: false }),
  );
  await approve(service,actors);
  let own = (await service.inventory(actors.buyer)).store;
  const rounded = { latitude: -33.510123, longitude: -70.750988 };
  assert.deepEqual(own.private.location, rounded);
  assert.equal((await service.store(created.storeId)).profile.location, null);
  const input = {
    ...business(),
    address: "Calle local 123",
    location: point,
    revision: own.revision,
    publicAddress: true,
  };
  for (const location of [
    { latitude: 91, longitude: 0 },
    { latitude: 0 },
    { latitude: "0", longitude: 0 },
    { latitude: NaN, longitude: 0 },
    [],
  ]) {
    await assert.rejects(
      service.saveProfile(actors.buyer, { ...input, location }),
      { code: "FIELDS_REQUIRED" },
    );
  }
  assert.equal(
    (await service.inventory(actors.buyer)).store.revision,
    own.revision,
  );
  await service.saveProfile(actors.buyer, input);
  assert.deepEqual(
    (await service.store(created.storeId)).profile.location,
    rounded,
  );
  own = (await service.inventory(actors.buyer)).store;
  await service.saveProfile(actors.buyer, {
    ...input,
    revision: own.revision,
    location: undefined,
    publicAddress: false,
  });
  own = (await service.inventory(actors.buyer)).store;
  assert.deepEqual(own.private.location, rounded);
  const publicStore = await service.store(created.storeId);
  assert.equal(publicStore.profile.location, null);
  const listing = piece({name: "Alternador", usage: "Usada"});
  await service.saveParts(actors.buyer, [listing]);
  const app = createAutoApp(service, async () => { throw Error("Anonymous"); });
  const { publicPages } = await import("../lib/automotive/pages.js");
  app.use(publicPages(service));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  for (const path of [
    "/api/auto/stores", "/api/auto/stores/" + created.storeId,
    "/api/auto/parts/" + listing.id, "/api/auto/catalog",
    "/negocios/" + created.storeId + "/negocio", "/piezas/" + listing.id + "/alternador",
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    const body = await response.text();
    assert.doesNotMatch(body, /Calle local 123|-33[.]51012|-70[.]75098/, path);
    if (path.startsWith("/piezas/")) assert.match(body, /Usada/);
  }
  for (const change of [{name:"Otra tienda"},{address:"Otra calle 123"},{location:null},
    {location:{latitude:-34,longitude:-71}},{region:"Maule"},{city:"Otra"},{commune:"Maipú"}]) {
    await assert.rejects(service.saveProfile(actors.buyer, {
      ...input, revision: own.revision, ...change,
    }), /contacta a Trovio/);
  }
  assert.equal((await service.store(created.storeId)).verified,true);
  assert.deepEqual((await service.inventory(actors.buyer)).store.private.location,rounded);
});

test("each business manages its own reusable catalog without changing existing inventory or the shared reference", async (t) => {
  const { service, actors } = await fixture(t);
  const owner = actors.vendor;
  const add = (kind, name, make) =>
    service.changeCatalog(owner, { kind, name, make });
  const {
    catalog: [brand],
  } = await add("make", "Marca local");
  const {
    catalog: [, model],
  } = await add("model", "Modelo local", "marca local");
  const {
    catalog: [, , part],
  } = await add("part", "Pieza especial");
  await add("model", "Modelo importado", "Toyota");
  assert.deepEqual((await service.inventory(actors.other)).catalog, []);
  assert.ok(
    !(await service.vehicleOptions()).some((v) => v.make === brand.name),
  );
  await assert.rejects(add("make", "TOYOTA"), { code: "FIELDS_REQUIRED" });
  await assert.rejects(add("part", "PÍEZA especial"), {
    code: "FIELDS_REQUIRED",
  });
  await assert.rejects(add("model", "Otro", "Marca inexistente"), {
    code: "FIELDS_REQUIRED",
  });
  await assert.rejects(
    service.changeCatalog(actors.other, null, part.id, true),
    { code: "CATALOG_NOT_FOUND" },
  );
  await assert.rejects(
    service.changeCatalog(actors.buyer, { kind: "part", name: "Pieza" }),
    { code: "STORE_FORBIDDEN" },
  );
  await assert.rejects(
    service.changeCatalog(
      { ...owner, verified: false },
      { kind: "part", name: "Pieza" },
    ),
    { code: "EMAIL_UNVERIFIED" },
  );
  const existing = piece({
    name: part.name,
    vehicle: { make: brand.name, model: model.name, year: 2014 },
  });
  await service.saveParts(owner, [existing]);
  await service.changeCatalog(
    owner,
    { kind: "make", name: "Marca actualizada" },
    brand.id,
  );
  assert.equal(
    (await service.inventory(owner)).catalog.find(
      (entry) => entry.id === model.id,
    ).make,
    "Marca actualizada",
  );
  await assert.rejects(service.changeCatalog(owner, null, brand.id, true), {
    code: "FIELDS_REQUIRED",
  });
  await service.changeCatalog(owner, null, model.id, true);
  await service.changeCatalog(owner, null, brand.id, true);
  await service.changeCatalog(owner, null, part.id, true);
  const inventory = await service.inventory(owner);
  assert.equal(inventory.catalog.length, 1);
  assert.equal(inventory.parts[0].name, part.name);
  assert.equal(inventory.parts[0].vehicle_make, brand.name);
  assert.equal(
    (await service.catalog({ q: part.name })).items[0].id,
    existing.id,
  );
});

test("free seller quota counts active listings, handles batch rollback, reactivation and competing requests", async (t) => {
  const { service, actors, query } = await fixture(t);
  const vendor = actors.vendor;
  const initial = Array.from({ length: 99 }, () => piece({ stock: 10 }));
  await service.saveParts(vendor, initial);
  const usage = async () => (await service.inventory(vendor)).sellerPlan;
  assert.equal((await usage()).activeCount, 99);
  assert.equal((await usage()).activeLimit, 100);
  const last = piece();
  await service.saveParts(vendor, [last]);
  assert.equal((await usage()).activeCount, 100);
  const extra = piece();
  const draft = piece({ state: "borrador" });
  await assert.rejects(service.saveParts(vendor, [draft, extra]), {
    code: "ACTIVE_LISTING_LIMIT",
  });
  assert.equal(
    (
      await query(
        "SELECT count(*)::int AS count FROM findi.auto_parts WHERE id IN ($1,$2)",
        [draft.id, extra.id],
      )
    ).rows[0].count,
    0,
  );
  await service.saveParts(vendor, [
    draft,
    piece({ state: "archivado" }),
    piece({ state: "pausado" }),
    piece({ availability: "vendida", stock: 0 }),
  ]);
  assert.equal((await usage()).activeCount, 100);
  await service.saveParts(vendor, [{ ...last, revision: 1, price: 12000 }]);
  await assert.rejects(
    service.saveParts(vendor, [{ ...draft, revision: 1, state: "publicado" }]),
    { code: "ACTIVE_LISTING_LIMIT" },
  );
  // Batch order cannot prevent users from exchanging one active listing for another.
  await service.saveParts(vendor, [
    { ...draft, revision: 1, state: "publicado" },
    { ...last, revision: 2, state: "pausado" },
  ]);
  assert.equal((await usage()).activeCount, 100);
  await assert.rejects(service.saveParts(vendor, [{ ...last, revision: 3 }]), {
    code: "ACTIVE_LISTING_LIMIT",
  });
  await service.saveParts(vendor, [
    {
      ...draft,
      revision: 2,
      state: "publicado",
      availability: "vendida",
      stock: 0,
    },
  ]);
  assert.equal((await usage()).activeCount, 99);
  const attempts = await Promise.allSettled([
    service.saveParts(vendor, [{ ...last, revision: 3 }]),
    service.saveParts(vendor, [piece()]),
  ]);
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  assert.equal(
    attempts.find((a) => a.status === "rejected").reason.code,
    "ACTIVE_LISTING_LIMIT",
  );
  assert.equal((await usage()).activeCount, 100);
  await service.saveParts(actors.other, [piece()]);
  assert.equal(
    (await service.inventory(actors.other)).sellerPlan.activeCount,
    1,
  );
});

test("independent free quotas: 100 loose pieces, 5 donors and unlimited linked listings", async (t) => {
  const { service, actors } = await fixture(t);
  const a = actors.vendor;
  const loose = Array.from({ length: 100 }, () => piece());
  await service.saveParts(a, loose);
  const car = () => ({id:randomUUID(), make:"Toyota", model:"Yaris", year:2014, state:"publicado"});
  const donors = Array.from({length:5}, car);
  for (const d of donors) await service.saveDonor(a,d);
  const extra = car();
  await assert.rejects(service.saveDonor(a,extra), {code:"ACTIVE_DONOR_LIMIT"});
  await service.saveDonor(a,{...extra,state:"borrador"});
  await assert.rejects(service.saveParts(a,[piece({donorId:extra.id})]), {code:"DONOR_NOT_PUBLISHED"});
  const linked = Array.from({length:101}, (_,i)=>piece({donorId:donors[i%5].id}));
  await service.saveParts(a,linked.slice(0,100));
  await service.saveParts(a,linked.slice(100));
  const usage = (await service.inventory(a)).sellerPlan;
  assert.equal(usage.activeCount,100);
  assert.equal(usage.donorCount,5);
  assert.equal(usage.linkedCount,101);
  assert.equal((await service.part(linked[0].id)).donor.id,donors[0].id);
  assert.equal((await service.part(loose[0].id)).id,loose[0].id);
  await assert.rejects(service.saveParts(a,[{...linked[0],revision:1,donorId:null}]), {code:"ACTIVE_LISTING_LIMIT"});
  await assert.rejects(service.saveParts(a,[piece()]), {code:"ACTIVE_LISTING_LIMIT"});
  await service.saveDonor(a,{...donors[0],revision:1,state:"archivado",archiveParts:true});
  await service.saveDonor(a,{...extra,revision:1});
  assert.equal((await service.inventory(a)).sellerPlan.donorCount,5);
});
test("public badges follow independent founder and verification states on stores, pieces and donor cars", async (t) => {
  const { service, actors, query } = await fixture(t);
  const a = actors.vendor;
  const car = { id: randomUUID(), make: "Toyota", model: "Yaris", year: 2014, state: "publicado" };
  await service.saveDonor(a, car);
  const part = piece({ donorId: car.id });
  await service.saveParts(a, [part]);
  async function assertBadges(founder, verified) {
    const store = await service.store("store");
    const catalog = await service.catalog({ storeId: "store" });
    const donor = await service.donor(car.id);
    for (const target of [
      store,
      (await service.part(part.id)).store,
      catalog.items.find(p => p.id === part.id)?.store,
      catalog.donors.find(d => d.id === car.id),
      donor.store,
      donor.parts.find(p => p.id === part.id)?.store,
    ]) {
      assert.ok(target, "Public item must still be visible");
      assert.equal(target.founder, founder);
      assert.equal(target.verified, verified);
    }
  }
  await assertBadges(false, true);
  await service.adminStore(actors.admin, "store", { founder: true, reason: "Pilot founder" });
  await assertBadges(true, true);
  // Losing manual verification does not remove the founder benefit or email eligibility.
  await query("UPDATE findi.stores SET auto_email_verified_at=now(),auto_verified_at=NULL WHERE id='store'");
  await assertBadges(true, false);
  await service.adminStore(actors.admin, "store", { founder: false, reason: "Test revocation" });
  await assertBadges(false, false);
});

test("founder admin grant is permanent, welcome is acknowledged, and quotas include all branches", async (t) => {
  const {service, actors, query}=await fixture(t);
  const a=actors.vendor;
  const {branches}=await import("../lib/automotive/branches.js");
  const run=(action,data={})=>branches(service,a,action,{storeId:"store",...data});
  await assert.rejects(service.adminStore(a,"store",{founder:true,reason:"test"}),{code:"ADMIN_REQUIRED"});
  await service.adminStore(actors.admin,"store",{founder:true,reason:"Pilot founder"});
  let inv=await service.inventory(a);
  assert.equal(inv.sellerPlan.id,"fundador");
  assert.equal(inv.sellerPlan.monthlyClp,0);
  assert.equal(inv.sellerPlan.activeLimit,200);
  assert.equal(inv.sellerPlan.donorLimit,10);
  assert.equal(inv.sellerPlan.photoLimit,null);
  assert.equal(inv.sellerPlan.featuredLimit,null);
  assert.equal(inv.showFounderWelcome,true);
  assert.equal((await service.account(a)).showFounderWelcome,true);
  await service.acknowledgeFounder(a);
  await service.adminStore(actors.admin,"store",{founder:true,reason:"Repeated grant"});
  assert.equal((await service.inventory(a)).showFounderWelcome,false);
  assert.equal((await service.store("store")).founder,true);
  assert.equal((await service.adminOverview(actors.admin)).stores.find(s=>s.id==="store").billing.amount,0);
  assert.equal((await service.statistics(a)).days,365);
  assert.ok((await run("list")).length);
  const local=await run("create",{name:"Quilicura",commune:"Quilicura",city:"Quilicura",phone:"56912345678"});
  const loose=Array.from({length:200},()=>piece());
  await service.saveParts(a,loose.slice(0,100));
  await service.saveParts(a,loose.slice(100,199));
  const localPiece=piece({name:"Local"});
  await run("piece",{branchId:local.id,piece:localPiece});
  assert.equal((await service.part(localPiece.id)).store.founder,true);
  await assert.rejects(run("piece",{branchId:local.id,piece:piece()}),{code:"ACTIVE_LISTING_LIMIT"});
  await assert.rejects(service.saveParts(a,[piece()]),{code:"ACTIVE_LISTING_LIMIT"});
  const cars=Array.from({length:10},()=>({id:randomUUID(),make:"Toyota",model:"Yaris",year:2014,state:"publicado"}));
  for(const car of cars) await service.saveDonor(a,car);
  await assert.rejects(service.saveDonor(a,{...cars[0],id:randomUUID()}),{code:"ACTIVE_DONOR_LIMIT"});
  const linked=piece({donorId:cars[9].id});
  await service.saveParts(a,[linked]);
  await service.featurePart(a,linked.id,true);
  assert.equal((await service.part(linked.id)).featured,true);
  inv=await service.inventory(a);
  assert.equal(inv.sellerPlan.activeCount,200);
  assert.equal(inv.sellerPlan.linkedCount,1);
  assert.equal(inv.sellerPlan.donorCount,10);
  await service.adminStore(actors.admin,"store",{founder:false,reason:"Test revocation"});
  inv=await service.inventory(a);
  assert.equal(inv.sellerPlan.id,"gratis");
  assert.equal(inv.donors.length,10);
  assert.equal(inv.donors.filter(d=>d.overLimit).length,5);
  assert.equal(inv.parts.length,201);
  assert.equal('founder' in (await service.store("store")),true);
  assert.equal((await service.store("store")).founder,false);
});
test("existing over-quota inventory stays intact and registration cannot activate paid plans", async (t) => {
  const { service, actors, query } = await fixture(t);
  const vendor = actors.vendor;
  const pieces = Array.from({ length: 100 }, () => piece());
  await service.saveParts(vendor, pieces);
  const legacy = piece();
  await query(
    `INSERT INTO findi.auto_parts (id,store_id,name,system,state,published,availability,stock,condition,vehicle_make,vehicle_model,vehicle_year) VALUES($1,'store','Pieza histórica','Otros','publicado',true,'disponible',1,'buen_estado','Toyota','Yaris',2014)`,
    [legacy.id],
  );
  assert.equal((await service.inventory(vendor)).sellerPlan.activeCount, 101);
  await service.saveParts(vendor, [
    { ...pieces[0], revision: 1, price: 10000 },
  ]);
  await assert.rejects(service.saveParts(vendor, [piece()]), {
    code: "ACTIVE_LISTING_LIMIT",
  });
  await service.saveParts(vendor, [
    { ...pieces[0], revision: 2, state: "pausado" },
  ]);
  assert.equal((await service.inventory(vendor)).sellerPlan.activeCount, 100);
  await assert.rejects(
    service.registerBusiness(actors.buyer, business({ phone: "000000000" })),
    { code: "PHONE_INVALID" },
  );
  await service.registerBusiness(
    actors.buyer,
    business({ plan: "profesional", sellerPlan: { activeLimit: 1000 } }),
  );
  assert.equal((await service.inventory(actors.buyer)).sellerPlan.id, "gratis");
});

test("Mercado Pago subscription confirms the individual payment before increasing quota and supports cancellation", async (t) => {
  const { service, actors } = await fixture(t);
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_NOT_CONFIGURED" },
  );
  let externalReference,
    remoteStatus = "pending",
    paymentStatus = "pending",
    paymentAmount = 9990;
  let creations = 0;
  const now = new Date().toISOString();
  const remote = () => ({
    id: "remote-subscription",
    collector_id: 123,
    application_id: 456,
    status: remoteStatus,
    external_reference: externalReference,
    init_point:
      "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=remote-subscription",
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      currency_id: "CLP",
      transaction_amount: 9990,
    },
  });
  service.billing = new MercadoPagoBilling(
    "fake-token",
    async (url, options) => {
      const path = new URL(url).pathname;
      if (path === "/preapproval/search") return Response.json({ results: [] });
      if (path === "/preapproval" && options.method === "POST") {
        const body = JSON.parse(options.body);
        assert.equal(body.auto_recurring.transaction_amount, 9990);
        assert.equal(body.auto_recurring.currency_id, "CLP");
        assert.equal(body.status, "pending");
        externalReference = body.external_reference;
        creations++;
        return Response.json(remote());
      }
      if (path === "/preapproval/remote-subscription") {
        if (options.method === "PUT")
          remoteStatus = JSON.parse(options.body).status;
        return Response.json(remote());
      }
      if (path === "/authorized_payments/search")
        return Response.json({
          results: [
            {
              preapproval_id: "remote-subscription",
              currency_id: "CLP",
              transaction_amount: 9990,
              debit_date: now,
              payment: { id: 1, status: paymentStatus },
            },
          ],
          paging: { total: 1 },
        });
      if (path === "/v1/payments/1")
        return Response.json({
          id: 1,
          collector_id: 123,
          live_mode: true,
          external_reference: externalReference,
          status: paymentStatus,
          currency_id: "CLP",
          transaction_amount: paymentAmount,
          date_approved: now,
          transaction_amount_refunded: 0,
        });
      throw new Error("Unexpected provider call");
    },
    { collector: "123", application: "456", mode: "hosted" },
  );
  const checkout = await service.startSubscription(
    actors.vendor,
    "crecimiento",
  );
  assert.match(checkout.checkoutUrl, /^https:\/\/www\.mercadopago\.cl/);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    100,
  );
  await service.startSubscription(actors.vendor, "crecimiento");
  assert.equal(creations, 1);
  await assert.rejects(
    service.startSubscription(actors.vendor, "profesional"),
    { code: "BILLING_ALREADY_EXISTS" },
  );
  remoteStatus = "authorized";
  await service.refreshSubscription(actors.vendor);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    100,
  );
  paymentStatus = "approved";
  paymentAmount = 19990;
  await service.refreshSubscription(actors.vendor);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    100,
  );
  paymentAmount = 9990;
  await service.refreshSubscription(actors.vendor);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    250,
  );
  assert.equal(
    (await service.inventory(actors.other)).sellerPlan.activeLimit,
    100,
  );
  const cancelled = await service.refreshSubscription(actors.vendor, true);
  assert.equal(cancelled.subscription.status, "cancelled");
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    250,
  );
  paymentStatus = "refunded";
  await service.refreshSubscription(actors.vendor);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    100,
  );
});

const merchant = { collector: "123", application: "456", mode: "hosted" };
const cycle = {
  transaction_amount: 9990,
  currency_id: "CLP",
  frequency: 1,
  frequency_type: "months",
};
const timeAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
function provider(service, config = merchant) {
  const state = {
    posts: 0,
    puts: 0,
    paths: [],
    matches: [],
    remote: {
      id: "sub",
      collector_id: 123,
      application_id: 456,
      status: "pending",
      auto_recurring: { ...cycle },
      init_point:
        "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=sub",
    },
    charges: [],
    payments: {},
  };
  service.billing = new MercadoPagoBilling(
    "fixture",
    async (url, options) => {
      const u = new URL(url),
        path = u.pathname;
      state.paths.push(path);
      const reply = Response.json.bind(Response);
      if (path === "/preapproval/search")
        return reply({ results: state.matches });
      if (path === "/preapproval_plan/template")
        return reply({
          id: "template",
          collector_id: 123,
          application_id: 456,
          status: "active",
          auto_recurring: { ...cycle, transaction_amount: 19990 },
          back_url: "https://trovio.cl/mi-negocio?billing=return",
        });
      if (path === "/preapproval") {
        if (state.nextRemote) state.remote = state.nextRemote;
        state.posts++;
        const body = JSON.parse(options.body);
        state.remote.external_reference = body.external_reference;
        state.payer = body.payer_email;
        if (body.card_token_id) {
          state.card =
            body.status === "authorized" &&
            body.preapproval_plan_id === "template" &&
            !body.auto_recurring;
          state.remote.preapproval_plan_id = "template";
          state.remote.auto_recurring.transaction_amount = 19990;
          state.remote.status = "authorized";
        }
        if (state.reject)
          return reply({ code: "invalid_card_token" }, { status: 400 });
        if (state.wait) await state.wait;
        if (state.timeout) throw Error("timeout");
        return reply(state.remote);
      }
      if (path === "/preapproval/sub") {
        if (options.method === "PUT") {
          state.puts++;
          state.remote.status = "cancelled";
        }
        return reply(state.remote);
      }
      if (path === "/authorized_payments/search") {
        if (state.fail) throw Error("temporary");
        state.limit = u.searchParams.get("limit");
        const offset = Number(u.searchParams.get("offset"));
        return reply({
          results: state.charges.slice(offset, offset + (state.size || 15)),
          paging: { total: state.total ?? state.charges.length },
        });
      }
      if (path === "/authorized_payments/91")
        return reply({ id: 91, preapproval_id: "sub" });
      if (path.startsWith("/v1/payments/"))
        return reply(state.payments[path.split("/").at(-1)]);
      throw Error("unexpected request");
    },
    config,
  );
  state.add = (id, days = 0) => {
    state.remote.status = "authorized";
    state.charges.push({
      id: 91,
      status: "processed",
      preapproval_id: "sub",
      debit_date: timeAgo(days),
      currency_id: "CLP",
      transaction_amount: 9990,
      payment: { id, status: "approved" },
    });
    state.payments[id] = {
      id,
      collector_id: 123,
      live_mode: true,
      external_reference: state.remote.external_reference,
      status: "approved",
      date_approved: timeAgo(days),
      currency_id: "CLP",
      transaction_amount: 9990,
      transaction_amount_refunded: 0,
    };
  };
  return state;
}
test("uncertain POST cannot be repeated or locally cancelled, delayed recovery succeeds", async (t) => {
  const { service, actors } = await fixture(t);
  const mp = provider(service);
  const start = () =>
    service.startSubscription(
      actors.vendor,
      "crecimiento",
      undefined,
      "payer@example.test",
    );
  let release;
  mp.wait = new Promise((r) => (release = r));
  mp.timeout = true;
  const initial = start();
  while (!mp.posts) await new Promise((r) => setTimeout(r, 5));
  const check = await service.tx((c) =>
    service.owner(actors.vendor, undefined, true, c),
  );
  assert.equal(check.auto_private.subscription.status, "creating");
  await assert.rejects(start, { code: "BILLING_PENDING" });
  release();
  await assert.rejects(initial, { code: "BILLING_UNAVAILABLE" });
  await assert.rejects(service.refreshSubscription(actors.vendor, true), {
    code: "BILLING_PENDING",
  });
  await assert.rejects(start, { code: "BILLING_PENDING" });
  assert.equal(mp.posts, 1);
  mp.matches = [mp.remote];
  await service.syncSubscriptions();
  assert.equal(
    (await service.inventory(actors.vendor)).subscription.status,
    "pending",
  );
  assert.equal(mp.payer, "payer@example.test");
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_PAYER_CHANGED" },
  );
  mp.fail = true;
  await service.refreshSubscription(actors.vendor, true);
  assert.equal(mp.puts, 1);
});
test("both methods keep card checkout inside Trovio and redirect only for wallet", async (t) => {
  for (const card of [true, false]) {
    const { service, actors } = await fixture(t);
    const mp = provider(service, {
      ...merchant, mode: "both", publicKey: "fixture-public",
      templates: { profesional: "template", crecimiento: "growth" },
    });
    const plan = service.sellerPlans().find(p => p.id === "profesional");
    assert.equal(plan.hosted, true);
    assert.equal(plan.publicKey, "fixture-public");
    const result = await service.startSubscription(actors.vendor,
      card ? "profesional" : "crecimiento", card ? { token: randomUUID() } : undefined);
    assert.equal(Boolean(result.checkoutUrl), !card);
    assert.equal(Boolean(mp.card), card);
  }
});

test("card plan, explicit rejection, token reuse, lost response and recovery", async (t) => {
  const { service, actors, query } = await fixture(t);
  const mp = provider(service, {
    ...merchant,
    mode: "card",
    templates: { profesional: "template" },
    publicKey: "fixture-public",
  });
  const start = (token, who = actors.vendor) =>
    service.startSubscription(who, "profesional", { token });
  await assert.rejects(start("bad"), { code: "FIELDS_REQUIRED" });
  const first = randomUUID(),
    second = randomUUID();
  mp.reject = true;
  await assert.rejects(start(first), { code: "BILLING_CARD_REJECTED" });
  await assert.rejects(start(first), { code: "BILLING_TOKEN_USED" });
  mp.reject = false;
  mp.timeout = true;
  await assert.rejects(start(second), { code: "BILLING_UNAVAILABLE" });
  await assert.rejects(start(second, actors.other), {
    code: "BILLING_TOKEN_USED",
  });
  await assert.rejects(start(randomUUID()), { code: "BILLING_PENDING" });
  assert.equal(mp.posts, 2);
  assert.equal(mp.card, true);
  mp.matches = [mp.remote];
  await service.refreshSubscription(actors.vendor);
  const inv = await service.inventory(actors.vendor);
  assert.equal(inv.subscription.status, "authorized");
  assert.equal(inv.sellerPlan.activeLimit, 100);
  const persisted = JSON.stringify(
    (await query("select auto_private from findi.stores")).rows,
  );
  assert.ok(!persisted.includes(first) && !persisted.includes(second));
});
test("payment ledger handles pagination, processed without capture, late approval, renewal, sparse history, partial refund and chargeback", async (t) => {
  const { service, actors } = await fixture(t);
  const mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  const refresh = async () =>
    (await service.refreshSubscription(actors.vendor)).subscription;
  mp.add(1, 10);
  mp.charges[0].payment.status = "authorized";
  assert.ok(!(await refresh()).paidUntil);
  mp.charges[0].payment.status = "rejected";
  assert.equal((await refresh()).paymentState, "rejected");
  mp.charges[0].payment.status = "approved";
  const payment = mp.payments[1];
  payment.status = "authorized";
  assert.ok(!(await refresh()).paidUntil);
  payment.status = "approved";
  for (const [key, value] of Object.entries({
    transaction_amount_refunded: undefined,
    collector_id: 99,
    live_mode: undefined,
    external_reference: "other",
    currency_id: "USD",
    transaction_amount: 19990,
    id: 99,
    date_approved: "invalid",
  })) {
    const old = payment[key];
    payment[key] = value;
    assert.ok(!(await refresh()).paidUntil, key);
    payment[key] = old;
  }
  payment.date_approved = timeAgo(6);
  const first = (await refresh()).paidUntil;
  assert.ok(Date.parse(first) > Date.now() + 20 * 86400000);
  mp.add(2);
  mp.size = 1;
  const second = (await refresh()).paidUntil;
  assert.ok(second > first);
  assert.equal(mp.limit, "15");
  mp.charges = [];
  mp.total = 2;
  assert.equal((await refresh()).paidUntil, second);
  mp.payments[2].transaction_amount_refunded = 100;
  const partial = await refresh();
  assert.equal(partial.paymentState, "partial");
  assert.equal(partial.paidUntil, second);
  mp.payments[2].status = "charged_back";
  assert.equal((await refresh()).paidUntil, first);
  payment.status = "refunded";
  assert.ok(!(await refresh()).paidUntil);
});

test("signed webhook queues before GET, quarantines unsigned IDs, retries, and ignores forged state", async (t) => {
  const { service, actors, query } = await fixture(t);
  const mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  const secret = randomUUID();
  const app = createAutoApp(
    service,
    async () => actors.vendor,
    JSON.stringify({ code: "123456", signingKey: randomUUID().repeat(2) }),
    secret,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const old = String(Date.now() - 3600000);
  async function send({
    id = "SUB",
    signed = id,
    body = id,
    rid = "req",
    ts = old,
    type = "subscription_preapproval",
    queryType = type,
    bad = false,
    extra = "",
  } = {}) {
    const manifest =
      (signed ? "id:" + signed.toLowerCase() + ";" : "") +
      (rid ? "request-id:" + rid + ";" : "") +
      "ts:" +
      ts +
      ";";
    const mac = createHmac("sha256", bad ? "wrong" : secret)
      .update(manifest)
      .digest("hex");
    const r = await fetch(
      base +
        "/api/auto/billing/webhook?type=" +
        queryType +
        (id ? "&data.id=" + id : "") +
        extra,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-signature": "ts=" + ts + ", v1=" + mac,
          ...(rid ? { "x-request-id": rid } : {}),
        },
        body: JSON.stringify({
          type,
          data: { id: body },
          status: "approved",
          transaction_amount: 999999,
        }),
      },
    );
    return r.status;
  }
  assert.equal((await fetch(base + "/api/auto/config")).status, 403);
  for (const forged of [
    { bad: true },
    { id: "other", signed: "SUB" },
    { body: "other" },
    { extra: "&data.id=SUB" },
    { extra: "&type=payment" },
    { queryType: "invalid" },
    { queryType: "subscription_authorized_payment", bad: true },
  ])
    assert.equal(await send(forged), 401);
  const real = service.pool.query;
  service.pool.query = async () => {
    throw Error("offline");
  };
  assert.equal(await send(), 503);
  service.pool.query = real;
  const count = mp.paths.length;
  assert.equal(await send(), 200);
  assert.equal(await send(), 200);
  assert.equal(
    await send({ rid: "", ts: String(Math.floor(Date.now() / 1000)) }),
    200,
  );
  assert.equal(await send({ id: "", body: "arbitrary" }), 200);
  assert.equal(await send({ id: "", body: "different" }), 200);
  assert.equal(mp.paths.length, count);
  const queue = (await query("SELECT payload FROM findi.auto_outbox")).rows;
  assert.equal(queue.length, 3);
  const mixed = { queryType: "subscription_authorized_payment" };
  assert.equal(await send(mixed), 200);
  assert.equal(await send(mixed), 200);
  const quarantined = await query(
    "SELECT payload FROM findi.auto_outbox WHERE payload->>'kind'='billing_reconcile'",
  );
  assert.deepEqual(
    quarantined.rows.map((row) => row.payload),
    [{ kind: "billing_reconcile" }, { kind: "billing_reconcile" }],
  );
  assert.deepEqual(
    queue.find((x) => x.payload.kind === "billing_reconcile").payload,
    { kind: "billing_reconcile" },
  );
  mp.fail = true;
  assert.equal((await dispatchOutbox(service)).failed, 2);
  mp.fail = false;
  await query("UPDATE findi.auto_outbox SET available_at=now()");
  assert.equal((await dispatchOutbox(service)).sent, 2);
  await service.syncSubscriptions();
  assert.equal(
    (await query("SELECT id FROM findi.auto_outbox WHERE state<>'enviado'"))
      .rows.length,
    0,
  );
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    100,
  );
  assert.ok(!mp.paths.some((p) => p.includes("arbitrary")));
  mp.add(1);
  for (const [type, id] of [
    ["subscription_authorized_payment", "91"],
    ["payment", "1"],
    ["subscription_preapproval_plan", "template"],
  ]) {
    assert.equal(await send({ type, id, rid: randomUUID() }), 200);
  }
  assert.equal((await dispatchOutbox(service)).sent, 3);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    250,
  );
  assert.ok(
    mp.paths.includes("/authorized_payments/91") &&
      mp.paths.includes("/preapproval_plan/template"),
  );
  mp.payments[1].status = "charged_back";
  await send({ type: "payment", id: "1", rid: "late" });
  await send({ rid: "out-of-order" });
  await dispatchOutbox(service);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeLimit,
    100,
  );
  assert.equal(await send({ type: "payment", id: "1", rid: "late" }), 200);
  assert.equal((await dispatchOutbox(service)).sent, 0);
});
test("unmatched event retries after the remote subscription becomes visible; checkout rejects client overrides", async (t) => {
  const { service, actors, query } = await fixture(t);
  const mp = provider(service);
  const app = createAutoApp(service, async () => ({
    uid: "vendor",
    email: actors.vendor.email,
    email_verified: true,
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const post = async (body) =>
    (
      await fetch(
        "http://127.0.0.1:" +
          server.address().port +
          "/api/auto/inventory/billing/checkout",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer fixture",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            planId: "crecimiento",
            monthlyClp: 9990,
            recurringConsent: true, termsVersion:"2027-01-01.1",
            ...body,
          }),
        },
      )
    ).status;
  for (const patch of [
    { monthlyClp: 1 },
    { recurringConsent: false },
    { termsVersion: "old" },
    { beforeVerification: "true" },
    { payerEmail: "different@example.test" },
    { amount: 0 },
    { cardNumber: "invalid" },
  ])
    assert.equal(await post(patch), 400);
  assert.equal(mp.posts, 0);
  await query(
    "INSERT INTO findi.auto_outbox(event_key,email,subject,payload) VALUES('early','','',$1)",
    [
      {
        kind: "billing",
        type: "subscription_authorized_payment",
        id: "91",
        key: "early",
      },
    ],
  );
  assert.equal((await dispatchOutbox(service)).failed, 1);
  assert.equal(await post({}), 200);
  assert.equal(mp.payer, actors.vendor.email);
  mp.add(1);
  await query("UPDATE findi.auto_outbox SET available_at=now()");
  assert.equal((await dispatchOutbox(service)).sent, 1);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
});
test("failed sync batch rotates past 30 failing stores", async (t) => {
  const { service, query } = await fixture(t);
  const mp = provider(service);
  await query(
    "INSERT INTO findi.users(id,role,name,email) SELECT 'rot'||i,'comprador','test','batch'||i||'@example.test' FROM generate_series(1,31) i",
  );
  await query(`INSERT INTO findi.stores(id,owner_id,business_name,business_type,auto_private)
    SELECT 'rot'||i,'rot'||i,'Test','desarmaduria',jsonb_build_object('subscription',jsonb_build_object('status','creating','reference','r'||i,'payerEmail','batch'||i||'@example.test')) FROM generate_series(1,31) i`);
  service.billing.recover = async (s) => {
    mp.paths.push(s.reference);
    throw Error("timeout");
  };
  t.mock.method(console, "warn", () => {});
  await service.syncSubscriptions();
  assert.equal(new Set(mp.paths).size, 30);
  await service.syncSubscriptions();
  assert.equal(new Set(mp.paths).size, 31);
});
test("slow reconciliation does not block inventory or override cancellation; expiration permits changing plan and late reversal stays archived", async (t) => {
  const { service, actors, query } = await fixture(t);
  const mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1);
  await service.refreshSubscription(actors.vendor);
  const real = service.billing.refresh.bind(service.billing);
  let release, signal;
  const block = new Promise((r) => (release = r)),
    ready = new Promise((r) => (signal = r));
  service.billing.refresh = async (s) => {
    const result = await real(s);
    signal();
    await block;
    return result;
  };
  const delayed = service.refreshSubscription(actors.vendor);
  await ready;
  await service.tx((c) => service.owner(actors.vendor, undefined, true, c));
  const cancelled = await service.refreshSubscription(actors.vendor, true);
  assert.ok(cancelled.subscription.paidUntil);
  release();
  await assert.rejects(delayed, { code: "BILLING_CHANGED" });
  await assert.rejects(
    service.startSubscription(actors.vendor, "profesional"),
    { code: "BILLING_ALREADY_EXISTS" },
  );
  service.billing.refresh = real;
  await service.syncSubscriptions();
  t.mock.method(
    Date,
    "now",
    () => Date.parse(cancelled.subscription.paidUntil) + 1000,
  );
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "gratis",
  );
  const old = structuredClone(mp.remote);
  mp.nextRemote = {
    ...mp.remote,
    id: "new",
    status: "pending",
    auto_recurring: { ...cycle, transaction_amount: 19990 },
    init_point:
      "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=new",
  };
  const changed = await service.startSubscription(actors.vendor, "profesional");
  assert.equal(changed.subscription.planId, "profesional");
  service.billing.refresh = real;
  mp.remote = old;
  mp.payments[1].status = "charged_back";
  await service.billingEvent({ type: "payment", id: "1", key: "late" });
  const data = (
    await query("select auto_private from findi.stores where id='store'")
  ).rows[0].auto_private;
  assert.equal(data.billingHistory[0].periods[1].state, "charged_back");
  assert.equal(data.subscription.remoteId, "new");
});
test("early reversal is terminal even if approval later arrives out of order; a legacy unconfirmed price stays locked", async (t) => {
  const { service, actors, query } = await fixture(t);
  const mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(9);
  mp.payments[9].status = "refunded";
  await service.refreshSubscription(actors.vendor);
  mp.payments[9].status = "approved";
  assert.equal(
    (await service.refreshSubscription(actors.vendor)).subscription.paidUntil,
    undefined,
  );
  await query("UPDATE findi.stores SET auto_private=$1 WHERE id='store2'", [
    {
      subscription: {
        amount: 200,
        reference: randomUUID(),
        planId: "crecimiento",
        status: "creating",
        payerEmail: actors.other.email,
      },
    },
  ]);
  await assert.rejects(service.startSubscription(actors.other, "crecimiento"), {
    code: "BILLING_PENDING",
  });
  await assert.rejects(service.refreshSubscription(actors.other, true), {
    code: "BILLING_PENDING",
  });
  assert.equal(mp.posts, 1);
  assert.equal(mp.puts, 0);
});
test("new sales are disabled by default and templates must match the configured collector, app and conditions", () => {
  const plan = { id: "crecimiento", monthlyClp: 9990 };
  const billing = new MercadoPagoBilling("fixture");
  assert.equal(billing.enabled(plan), false);
  const enabled = new MercadoPagoBilling("fixture", fetch, {
    ...merchant,
    mode: "card",
    templates: { crecimiento: "plan" },
    publicKey: "fixture-public",
  });
  const template = {
    id: "plan",
    collector_id: 123,
    application_id: 456,
    status: "active",
    auto_recurring: cycle,
    back_url: "https://trovio.cl/mi-negocio?billing=return",
  };
  enabled.checkTemplate(template, plan);
  const unsafe = new MercadoPagoBilling(
    "fixture-public",
    fetch,
    enabled.config,
  );
  assert.equal(unsafe.enabled(plan), false);
  for (const invalid of [
    { id: "other" },
    { application_id: 100 },
    { collector_id: 100 },
    { status: "inactive" },
    { auto_recurring: { ...cycle, transaction_amount: 10 } },
    { auto_recurring: { ...cycle, frequency: 2 } },
    { back_url: "https://example.test" },
  ])
    assert.throws(() =>
      enabled.checkTemplate({ ...template, ...invalid }, plan),
    );
});

test("R01 cancellation before first reconciliation blocks overlap and recovers a late charge", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1);
  mp.remote.summarized = { charged_quantity: 1 };
  const charges = mp.charges;
  mp.charges = [];
  await service.refreshSubscription(actors.vendor, true);
  await service.syncSubscriptions();
  await assert.rejects(
    service.startSubscription(actors.vendor, "profesional"),
    { code: "BILLING_ALREADY_EXISTS" },
  );
  assert.equal(mp.posts, 1);
  mp.charges = charges;
  await service.syncSubscriptions();
  const inv = await service.inventory(actors.vendor);
  assert.equal(inv.subscription.status, "cancelled");
  assert.equal(inv.sellerPlan.id, "crecimiento");
  await assert.rejects(
    service.startSubscription(actors.vendor, "profesional"),
    { code: "BILLING_ALREADY_EXISTS" },
  );
});
for (const reversalFirst of [false, true])
  test(
    "R02 cancelled contract concurrent evidence, reversal first=" +
      reversalFirst,
    async (t) => {
      const { service, actors, query } = await fixture(t),
        mp = provider(service);
      await service.startSubscription(actors.vendor, "crecimiento");
      mp.add(1);
      await service.refreshSubscription(actors.vendor);
      await service.refreshSubscription(actors.vendor, true);
      const original = service.billing.refresh.bind(service.billing);
      let signal, release;
      const ready = new Promise((r) => (signal = r)),
        pause = new Promise((r) => (release = r));
      service.billing.refresh = async (s, p) => {
        const result = await original(s, p);
        if (p) {
          signal();
          await pause;
        }
        return result;
      };
      await query(
        "INSERT INTO findi.auto_outbox(event_key,email,subject,payload) VALUES('race','','',$1)",
        [{ kind: "billing", type: "payment", id: "1", key: "race" }],
      );
      mp.payments[1].status = reversalFirst ? "approved" : "charged_back";
      const job = dispatchOutbox(service);
      await ready;
      mp.payments[1].status = reversalFirst ? "charged_back" : "approved";
      await service.refreshSubscription(actors.vendor);
      release();
      assert.equal((await job).failed, 1);
      assert.equal(
        (
          await query(
            "SELECT state FROM findi.auto_outbox WHERE event_key='race'",
          )
        ).rows[0].state,
        "fallido",
      );
      service.billing.refresh = original;
      mp.payments[1].status = reversalFirst ? "approved" : "charged_back";
      await query("UPDATE findi.auto_outbox SET available_at=now()");
      assert.equal((await dispatchOutbox(service)).sent, 1);
      assert.equal(
        (await service.inventory(actors.vendor)).sellerPlan.id,
        "gratis",
      );
    },
  );
test("R03 identical signed manifest cannot suppress another topic", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1);
  const secret = randomUUID(),
    app = createAutoApp(service, async () => actors.vendor, undefined, secret);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const url =
    "http://127.0.0.1:" +
    server.address().port +
    "/api/auto/billing/webhook?data.id=1";
  const sig = createHmac("sha256", secret)
    .update("id:1;ts:1700000000;")
    .digest("hex");
  async function send(type) {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-signature": "ts=1700000000,v1=" + sig,
      },
      body: JSON.stringify({ type, data: { id: 1 }, status: "approved" }),
    });
    assert.equal(r.status, 200);
  }
  await send("subscription_preapproval_plan");
  await send("payment");
  await send("payment");
  assert.equal((await query("SELECT * FROM findi.auto_outbox")).rows.length, 2);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "gratis",
  );
  await dispatchOutbox(service);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
  await send("payment");
  assert.equal((await query("SELECT * FROM findi.auto_outbox")).rows.length, 2);
});
for (const reversal of ["charged_back", "refunded"])
  test("R04 legacy period vs " + reversal, async (t) => {
    const { service, actors, query } = await fixture(t),
      mp = provider(service);
    await service.startSubscription(actors.vendor, "crecimiento");
    mp.add(1);
    const now = new Date();
    now.setUTCDate(1);
    mp.payments[1].date_approved = mp.charges[0].debit_date = now.toISOString();
    now.setUTCMonth(now.getUTCMonth() + 1);
    const expiry = now.toISOString().replace("Z", "+00:00");
    await query(
      "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription,paidUntil}',to_jsonb($1::text)) WHERE id='store'",
      [expiry],
    );
    const charges = mp.charges;
    mp.charges = [];
    const refresh = async () =>
      (await service.refreshSubscription(actors.vendor)).subscription;
    assert.equal((await refresh()).paidUntil, expiry);
    mp.charges = charges;
    mp.payments[1].status = reversal;
    mp.charges[0].payment.status = reversal;
    mp.payments[1].external_reference = "different";
    assert.equal((await refresh()).paidUntil, expiry);
    delete mp.payments[1].external_reference;
    assert.equal((await refresh()).paidUntil, expiry);
    const admin = { ...actors.admin, secondFactor: "totp" };
    assert.equal(
      (await service.billingReview(admin)).reservations[0].legacyReview,
      "true",
    );
    if (reversal === "charged_back") mp.payments[1].preapproval_id = "sub";
    else mp.payments[1].external_reference = mp.remote.external_reference;
    assert.equal((await refresh()).paidUntil, undefined);
    mp.charges = [];
    assert.equal((await refresh()).paidUntil, undefined);
  });
test("R05 uncertain reservation can only bind a verified remote contract without reposting", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  mp.timeout = true;
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_UNAVAILABLE" },
  );
  const admin = { ...actors.admin, secondFactor: "totp" };
  const recover = (actor) => service.reconcileBilling(actor, "store", "sub");
  await assert.rejects(recover(actors.vendor), { code: "ADMIN_REQUIRED" });
  await assert.rejects(recover(actors.admin), { code: "MFA_REQUIRED" });
  const reference = mp.remote.external_reference;
  mp.remote.external_reference = "other";
  await assert.rejects(recover(admin), { code: "BILLING_MISMATCH" });
  mp.remote.external_reference = reference;
  mp.add(1);
  await recover(admin);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
  assert.equal(mp.posts, 1);
  assert.equal(mp.puts, 0);
});

test("R05 exhausted delivery stays visible and only MFA may requeue it for reconciliation", async (t) => {
  const { service, query, actors } = await fixture(t),
    mp = provider(service);
  const admin = { ...actors.admin, secondFactor: "totp" };
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(7);
  mp.fail = true;
  const key = randomUUID();
  const { id: job } = (
    await query(
      "INSERT INTO findi.auto_outbox(event_key,email,subject,payload,attempts) VALUES($1,'','',$2,11) RETURNING id",
      [
        key,
        { kind: "billing", type: "subscription_preapproval", id: "sub", key },
      ],
    )
  ).rows[0];
  assert.equal((await dispatchOutbox(service)).failed, 1);
  await query("UPDATE findi.auto_outbox SET available_at=now()");
  assert.deepEqual(await dispatchOutbox(service), { sent: 0, failed: 0 });
  await assert.rejects(service.billingReview(actors.vendor), {
    code: "ADMIN_REQUIRED",
  });
  assert.equal((await service.billingReview(admin)).exhausted[0].id, job);
  await assert.rejects(service.retryBillingEvent(actors.admin, job), {
    code: "MFA_REQUIRED",
  });
  await service.retryBillingEvent(admin, job);
  await assert.rejects(service.retryBillingEvent(admin, job), {
    code: "BILLING_JOB_UNAVAILABLE",
  });
  mp.fail = false;
  assert.equal((await dispatchOutbox(service)).sent, 1);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
  assert.equal((await service.billingReview(admin)).exhausted.length, 0);
  assert.equal(mp.posts, 1);
  assert.equal(mp.puts, 0);
});
test("F07 payment must match reference, merchant, contract and application; partial refund cannot create access", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1);
  const refresh = async () =>
    (await service.refreshSubscription(actors.vendor)).subscription;
  for (const [key, value] of [
    ["external_reference", undefined],
    ["external_reference", ""],
    ["preapproval_id", "other"],
    ["application_id", 111],
    ["transaction_amount_refunded", 100],
    ["refunds", [{ amount: 100 }]],
  ]) {
    const old = mp.payments[1][key];
    mp.payments[1][key] = value;
    assert.equal((await refresh()).paidUntil, undefined, key);
    mp.payments[1][key] = old;
  }
  const until = (await refresh()).paidUntil;
  assert.ok(until);
  mp.payments[1].transaction_amount_refunded = 50;
  assert.equal((await refresh()).paidUntil, until);
  assert.equal((await refresh()).paymentState, "partial");
  mp.payments[1].transaction_amount_refunded = 9990;
  assert.equal((await refresh()).paidUntil, undefined);
});
test("billing month ends clamp to leap day, ordinary February, 30-day months and next year", async () => {
  const { paidMonthEnd } = await import("../lib/automotive/billing.js");
  for (const [start, end] of [
    ["2024-01-31", "2024-02-29"],
    ["2025-01-31", "2025-02-28"],
    ["2026-03-31", "2026-04-30"],
    ["2026-12-31", "2027-01-31"],
  ]) {
    const stamp = "T23:59:59.123Z";
    assert.equal(paidMonthEnd(start + stamp), end + stamp);
  }
});
test("R01 reversal drops quota without deleting active inventory; editing and pausing still work", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1);
  await service.refreshSubscription(actors.vendor);
  const items = Array.from({ length: 101 }, () => piece());
  await service.saveParts(actors.vendor, items.slice(0, 100));
  await service.saveParts(actors.vendor, items.slice(100));
  mp.payments[1].status = "charged_back";
  await service.refreshSubscription(actors.vendor);
  const inv = await service.inventory(actors.vendor);
  assert.equal(inv.sellerPlan.activeLimit, 100);
  assert.equal(inv.sellerPlan.activeCount, 101);
  await assert.rejects(service.saveParts(actors.vendor, [piece()]), {
    code: "ACTIVE_LISTING_LIMIT",
  });
  await service.saveParts(actors.vendor, [
    { ...items[0], revision: 1, price: 20000 },
  ]);
  await service.saveParts(actors.vendor, [
    { ...items[0], revision: 2, state: "pausado" },
  ]);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.activeCount,
    100,
  );
});

test("N01 only a confirmed historical rejection and a settled later cycle permit a switch", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1, 28);
  const old = mp.charges[0];
  old.payment.status = mp.payments[1].status = "rejected";
  mp.add(2, 27);
  mp.add(3);
  const { subscription } = await service.refreshSubscription(actors.vendor);
  await service.refreshSubscription(actors.vendor, true);
  t.mock.method(Date, "now", () => Date.parse(subscription.paidUntil) + 1000);
  const change = () => service.startSubscription(actors.vendor, "profesional");
  const blocked = async () => {
    await assert.rejects(change(), { code: "BILLING_ALREADY_EXISTS" });
    assert.equal(mp.posts, 1);
  };
  old.status = "recycling";
  await blocked();
  old.status = "processed";
  mp.payments[1].status = "authorized";
  await blocked();
  mp.payments[1].status = "rejected";
  mp.total = 4;
  await blocked();
  mp.total = 3;
  old.payment.status = "pending";
  await blocked();
  old.payment.status = "rejected";
  mp.nextRemote = {
    ...mp.remote,
    id: "next",
    status: "pending",
    auto_recurring: { ...cycle, transaction_amount: 19990 },
    init_point:
      "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=next",
  };
  assert.equal((await change()).subscription.planId, "profesional");
  assert.equal(mp.posts, 2);
});
test("N02 N03 absent fields, zero counters and account money racing a cancellation all require settlement", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  const admin = { ...actors.admin, secondFactor: "totp" };
  await service.startSubscription(actors.vendor, "crecimiento");
  const raw = service.billing.request.bind(service.billing);
  service.billing.request = async (path, method, ...args) => {
    if (method === "PUT") mp.remote.payment_method_id = "account_money";
    return raw(path, method, ...args);
  };
  const prior = (
    await query("SELECT auto_private FROM findi.stores WHERE id='store'")
  ).rows[0].auto_private.subscription;
  for (const fields of [
    {},
    {
      card_id: null,
      summarized: { charged_quantity: 0, pending_charge_quantity: 0 },
    },
  ]) {
    Object.assign(mp.remote, fields, {
      status: "pending",
      payment_method_id: null,
    });
    const cancelled = await service.billing.cancel(prior);
    assert.equal(cancelled.settlementPending, true);
  }
  mp.remote.status = "authorized";
  await service.refreshSubscription(actors.vendor, true);
  await service.syncSubscriptions();
  const recover = await service.reconcileBilling(admin, "store", "sub");
  assert.equal(recover.settlementPending, true);
  await service.recordBillingCase(admin, "store", prior.reference, "MP-1234");
  assert.equal(
    (await query("SELECT * FROM findi.auto_audit WHERE action='billing_case'"))
      .rows.length,
    1,
  );
  const blocked = async () =>
    assert.rejects(service.startSubscription(actors.vendor, "profesional"), {
      code: "BILLING_ALREADY_EXISTS",
    });
  await blocked();
  mp.add(1, 65);
  mp.remote.status = "cancelled";
  delete mp.remote.summarized;
  await blocked();
  mp.remote.summarized = { charged_quantity: 1 };
  await blocked();
  mp.add(2);
  mp.remote.status = "cancelled";
  await service.syncSubscriptions();
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
  assert.equal(mp.posts, 1);
});
test("N05 quarantine bounded batch, exhausted review and recovery after a delayed creation", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  mp.timeout = true;
  await assert.rejects(service.startSubscription(actors.vendor, "crecimiento"));
  await query(
    "INSERT INTO findi.auto_outbox(event_key,email,subject,payload,attempts) SELECT 'batch-'||i,'','',$1,11 FROM generate_series(1,31) i",
    [{ kind: "billing_reconcile" }],
  );
  await service.syncSubscriptions();
  const admin = { ...actors.admin, secondFactor: "totp" };
  const { exhausted } = await service.billingReview(admin);
  assert.equal(exhausted.length, 30);
  assert.equal(
    (await query("SELECT id FROM findi.auto_outbox WHERE state='pendiente'"))
      .rows.length,
    1,
  );
  await service.retryBillingEvent(admin, exhausted[0].id);
  mp.matches = [mp.remote];
  await service.syncSubscriptions();
  assert.equal(
    (await query("SELECT id FROM findi.auto_outbox WHERE state='enviado'")).rows
      .length,
    2,
  );
  assert.equal(mp.posts, 1);
});
async function localBillingHttp(t, service) {
  const app = createAutoApp(service, async (key) => {
    const [uid, verified, mfa] = key.split(".");
    return {
      uid,
      email: uid + "@example.test",
      email_verified: verified === "yes",
      firebase: { sign_in_second_factor: mfa },
    };
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  return async (path, body, key = "admin.yes.totp", method=body?"POST":"GET") => {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/auto/" + path,
      {
        method,
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    return { status: response.status, json: await response.json() };
  };
}
test("R05 HTTP operator scope, other store, inactive account, MFA, queue kind, rollback and race", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  const api = await localBillingHttp(t, service);
  mp.timeout = true;
  await assert.rejects(service.startSubscription(actors.vendor, "crecimiento"));
  const ref = mp.remote.external_reference;
  await assert.rejects(service.startSubscription(actors.other, "crecimiento"));
  const path = "admin/billing/stores/store/reconcile",
    body = { remoteId: "sub" };
  for (const who of [
    "admin.no.totp",
    "vendor.yes.totp",
    "admin.yes",
    "admin.yes.invalid",
  ])
    assert.equal((await api(path, body, who)).status, 403);
  await query(
    "UPDATE findi.users SET account_status='suspendido' WHERE id='admin'",
  );
  assert.equal((await api(path, body)).status, 423);
  await query(
    "UPDATE findi.users SET account_status='activo' WHERE id='admin'",
  );
  assert.equal((await api(path, body)).status, 502);
  const job = (
    await query(
      "INSERT INTO findi.auto_outbox(event_key,email,subject,payload,state,attempts) VALUES('other','','',$1,'fallido',12) RETURNING id",
      [{ kind: "cleanup" }],
    )
  ).rows[0].id;
  assert.equal(
    (await api("admin/billing/events/" + job + "/retry", {})).status,
    409,
  );
  mp.remote.external_reference = ref;
  const audit = service.audit.bind(service);
  service.audit = async () => {
    throw Error("audit unavailable");
  };
  assert.equal((await api(path, body)).status, 500);
  assert.equal(
    (await service.inventory(actors.vendor)).subscription.status,
    "creating",
  );
  service.audit = audit;
  const refresh = service.billing.refresh.bind(service.billing);
  let unblock,
    count = 0;
  const both = new Promise((r) => (unblock = r));
  service.billing.refresh = async (s) => {
    const v = await refresh(s);
    if (++count === 2) unblock();
    await both;
    return v;
  };
  const result = await Promise.all([api(path, body), api(path, body)]);
  assert.deepEqual(result.map((x) => x.status).sort(), [200, 409]);
  assert.equal(
    (
      await query(
        "SELECT * FROM findi.auto_audit WHERE action='billing_recovery'",
      )
    ).rows.length,
    1,
  );
  assert.equal(mp.posts, 2);
  assert.equal(mp.puts, 0);
});
test("checkout strips sensitive URL components and no synthetic card or device token reaches storage, responses or logs", async (t) => {
  const { service, query } = await fixture(t);
  const api = await localBillingHttp(t, service);
  const mp = provider(service);
  const markers = Array.from({ length: 8 }, () => randomUUID());
  const logs = [],
    responses = [];
  for (const key of ["log", "warn", "error", "info", "debug"])
    t.mock.method(console, key, (...args) => logs.push(args));
  mp.remote.init_point += "&access_token=" + markers[0] + "#" + markers[1];
  const checkout = async (planId, monthlyClp, who, fields = {}) => {
    const result = await api(
      "inventory/billing/checkout",
      {
        planId,
        monthlyClp,
        recurringConsent: true, termsVersion:"2027-01-01.1",
        ...fields,
      },
      who + ".yes",
    );
    responses.push(result);
    return result.status;
  };
  assert.equal(await checkout("crecimiento", 9990, "vendor"), 200);
  const card = provider(service, {
    ...merchant,
    mode: "card",
    templates: { profesional: "template" },
    publicKey: "fixture-public",
  });
  for (const [i, status] of [
    [2, 422],
    [4, 503],
    [6, 409],
  ]) {
    card.reject = i === 2;
    card.timeout = i === 4;
    assert.equal(
      await checkout("profesional", 19990, "other", {
        token: markers[i],
        device: markers[i + 1],
      }),
      status,
    );
  }
  const saved = [];
  for (const table of ["stores", "auto_outbox", "auto_audit", "users"])
    saved.push((await query("SELECT * FROM findi." + table)).rows);
  const output = JSON.stringify([saved, responses, logs]);
  assert.ok(!markers.some((marker) => output.includes(marker)));
});

test("R04 reversal from an older cycle preserves legacy access and flags ambiguity for support", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  const until = new Date(Date.now() + 86400000).toISOString();
  await query(
    "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription,paidUntil}',to_jsonb($1::text)) WHERE id='store'",
    [until],
  );
  mp.add(9, 65);
  mp.payments[9].status = "charged_back";
  mp.charges[0].payment.status = "charged_back";
  const { subscription } = await service.refreshSubscription(actors.vendor);
  assert.equal(subscription.paidUntil, until);
  const admin = { ...actors.admin, secondFactor: "totp" };
  assert.equal(
    (await service.billingReview(admin)).reservations[0].legacyReview,
    "true",
  );
  const saved = (
    await query("SELECT auto_private FROM findi.stores WHERE id='store'")
  ).rows[0].auto_private.subscription;
  assert.equal(saved.periods[9].state, "charged_back");
  assert.equal(saved.legacyUntil, until);
});
test("R05 review age is an escalation threshold only and cannot release a lost POST", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  const admin = { ...actors.admin, secondFactor: "phone" };
  mp.timeout = true;
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_UNAVAILABLE" },
  );
  assert.equal((await service.billingReview(admin)).reservations.length, 0);
  await query(
    "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription,consentAt}',to_jsonb($1::text)) WHERE id='store'",
    [timeAgo(2)],
  );
  await service.syncSubscriptions();
  const { reservations } = await service.billingReview(admin);
  assert.equal(reservations[0].reference, mp.remote.external_reference);
  assert.equal(
    (await service.inventory(actors.vendor)).subscription.reviewRequired,
    true,
  );
  await assert.rejects(
    service.recordBillingCase(admin, "store", randomUUID(), "MP-12345"),
    { code: "BILLING_CHANGED" },
  );
  await service.recordBillingCase(
    admin,
    "store",
    reservations[0].reference,
    "MP-12345",
  );
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_PENDING" },
  );
  assert.equal(mp.posts, 1);
});

test("P0 cancellation of a provably unsent reservation fences a delayed sender and is idempotent", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  const commit = service.commitBilling.bind(service);
  let wake, release;
  const ready = new Promise((r) => (wake = r)),
    paused = new Promise((r) => (release = r));
  service.commitBilling = async (...args) => {
    if (args[3] === "claim") {
      service.commitBilling = commit;
      wake();
      await paused;
    }
    return commit(...args);
  };
  const start = () => service.startSubscription(actors.vendor, "crecimiento");
  const delayed = start();
  await ready;
  await assert.rejects(start(), { code: "BILLING_PENDING" });
  await service.syncSubscriptions();
  assert.equal(mp.paths.length, 0);
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await service.refreshSubscription(actors.vendor, true)).subscription
        .status,
      "cancelled",
    );
  assert.equal(mp.paths.length, 0);
  assert.equal(
    (
      await query(
        "SELECT * FROM findi.auto_audit WHERE action='billing_abandon_unsent'",
      )
    ).rows.length,
    1,
  );
  await start();
  release();
  await assert.rejects(delayed, { code: "BILLING_CHANGED" });
  await start();
  assert.equal(mp.posts, 1);
  assert.equal(mp.puts, 0);
});
test("P0 crash after the durable claim stays blocked even if transport was never reached", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  service.billing.create = async () => {
    throw Error("simulated interruption");
  };
  await assert.rejects(service.startSubscription(actors.vendor, "crecimiento"));
  for (let i = 0; i < 2; i++) {
    await service.syncSubscriptions();
    await assert.rejects(service.refreshSubscription(actors.vendor, true), {
      code: "BILLING_PENDING",
    });
    await assert.rejects(
      service.startSubscription(actors.vendor, "profesional"),
      { code: "BILLING_PENDING" },
    );
  }
  assert.equal(mp.posts, 0);
  assert.equal(mp.puts, 0);
});
test("legacy hosted growth store reuses pending link until authorization and individual approval", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  const reference = randomUUID();
  mp.remote.external_reference = reference;
  const savePending = (amount) => query(
    "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription}',$1::jsonb) WHERE id='store'",
    [
      {
        planId: "crecimiento",
        status: "pending",
        remoteId: "sub",
        amount,
        payerEmail: actors.vendor.email,
        reference,
        checkoutUrl: mp.remote.init_point,
      },
    ],
  );
  await savePending(1000);
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_ALREADY_EXISTS" },
  );
  await savePending(9990);
  for (let i = 0; i < 2; i++) {
    const response = await service.startSubscription(
      actors.vendor,
      "crecimiento",
    );
    assert.equal(response.checkoutUrl, mp.remote.init_point);
    assert.equal(response.subscription.status, "pending");
  }
  mp.remote.status = "authorized";
  await service.refreshSubscription(actors.vendor);
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "gratis",
  );
  mp.add(1);
  await service.syncSubscriptions();
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
  assert.equal(mp.posts, 0);
  assert.equal(mp.puts, 0);
});

test("N02 rejected-only history, expired periods and partial refunds block replacement while a late approval is reconciled", async (t) => {
  const { service, actors } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  mp.add(1, 65);
  mp.charges[0].payment.status = mp.payments[1].status = "rejected";
  await service.refreshSubscription(actors.vendor, true);
  const blocked = async () => {
    await service.syncSubscriptions();
    assert.equal(
      (await service.inventory(actors.vendor)).subscription.settlementPending,
      true,
    );
    await assert.rejects(
      service.startSubscription(actors.vendor, "profesional"),
      { code: "BILLING_ALREADY_EXISTS" },
    );
    assert.equal(mp.posts, 1);
  };
  await blocked();
  mp.add(2, 45);
  mp.remote.status = "cancelled";
  await blocked();
  mp.add(3, 1);
  mp.remote.status = "cancelled";
  mp.payments[3].transaction_amount_refunded = 100;
  await blocked();
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "gratis",
  );
  mp.add(4, 1);
  mp.remote.status = "cancelled";
  await service.syncSubscriptions();
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
  await blocked();
});

for (const adminFirst of [true, false])
  test(
    "P0 stale moderation snapshot cannot rewind a billing claim, admin first=" +
      adminFirst,
    async (t) => {
      const { service, actors, query } = await fixture(t),
        mp = provider(service);
      const owner = service.owner.bind(service),
        commit = service.commitBilling.bind(service);
      const moderate = () =>
        service.adminStore(actors.admin, "store", {
          state: "activo",
          whatsapp: true,
          reason: "fixture",
        });
      let stale;
      service.owner = async (...args) =>
        args[0].admin ? stale : owner(...args);
      service.commitBilling = async (...args) => {
        if (args[3] === "claim") {
          stale = await owner(actors.admin, "store");
          assert.equal(
            stale.auto_private.subscription.dispatchState,
            "prepared",
          );
          if (adminFirst) await moderate();
        }
        return commit(...args);
      };
      mp.timeout = true;
      const start = () =>
        service.startSubscription(actors.vendor, "crecimiento");
      await assert.rejects(start(), { code: "BILLING_UNAVAILABLE" });
      if (!adminFirst) await moderate();
      const row = (
        await query(
          "SELECT auto_private,auto_profile FROM findi.stores WHERE id='store'",
        )
      ).rows[0];
      assert.equal(row.auto_private.subscription.dispatchState, "claimed");
      assert.equal(row.auto_profile.whatsapp, true);
      await assert.rejects(service.refreshSubscription(actors.vendor, true), {
        code: "BILLING_PENDING",
      });
      await assert.rejects(start(), { code: "BILLING_PENDING" });
      assert.equal(mp.posts, 1);
    },
  );

test("expiration verifies an idle checkout, retries outages and preserves late payments", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  const age = (minutes) =>
    query(
      "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription,consentAt}',to_jsonb($1::text)) WHERE id='store'",
      [new Date(Date.now() - minutes * 60000).toISOString()],
    );
  await age(29);
  await service.syncSubscriptions();
  await age(31);
  mp.fail = true;
  await service.syncSubscriptions();
  mp.fail = false;
  mp.total = 1;
  await service.syncSubscriptions();
  mp.total = 0;
  mp.remote.payment_method_id = "account_money";
  await service.syncSubscriptions();
  delete mp.remote.payment_method_id;
  assert.equal(mp.puts, 0);
  await service.syncSubscriptions();
  await service.syncSubscriptions();
  assert.equal(mp.puts, 1);
  const { subscription } = await service.inventory(actors.vendor);
  assert.equal(subscription.status, "cancelled");
  assert.ok(subscription.expiredAt);
  assert.equal(subscription.settlementPending, true);
  await assert.rejects(
    service.startSubscription(actors.vendor, "crecimiento"),
    { code: "BILLING_ALREADY_EXISTS" },
  );
  mp.add(1);
  mp.total = 1;
  await service.syncSubscriptions();
  assert.equal(
    (await service.inventory(actors.vendor)).sellerPlan.id,
    "crecimiento",
  );
});

test("legacy pending checkout authorized during charge search is never expired", async (t) => {
  const { service, actors, query } = await fixture(t),
    mp = provider(service);
  await service.startSubscription(actors.vendor, "crecimiento");
  await query(
    "UPDATE findi.stores SET auto_private=auto_private #- '{subscription,consentAt}' WHERE id='store'",
  );
  mp.remote.date_created = timeAgo(1);
  const request = service.billing.request.bind(service.billing);
  service.billing.request = async (path, ...args) => {
    const result = await request(path, ...args);
    if (path.startsWith("/authorized_payments/search"))
      mp.remote.status = "authorized";
    return result;
  };
  await service.syncSubscriptions();
  assert.equal(mp.puts, 0);
  assert.equal(
    (await service.inventory(actors.vendor)).subscription.status,
    "authorized",
  );
});

for (const automatic of [true, false])
  test(`confirmed ${automatic ? "expiry" : "early cancellation"} requires two empty payment sources before retry`, async (t) => {
    const { service, actors, query } = await fixture(t),
      mp = provider(service);
    await service.startSubscription(actors.vendor, "crecimiento");
    const prior = (
      await query("SELECT auto_private FROM findi.stores WHERE id='store'")
    ).rows[0].auto_private.subscription;
    const ago = (minutes) =>
      new Date(Date.now() - minutes * 60000).toISOString();
    const expiredAt = ago(15);
    const created = ago(automatic ? 55 : 32);
    Object.assign(mp.remote, {
      status: "cancelled",
      last_modified: expiredAt,
      date_created: created,
      payment_method_id: null,
      payment_method_id_secondary: null,
      summarized: {
        charged_quantity: null,
        pending_charge_quantity: null,
        charged_amount: null,
        pending_charge_amount: null,
        last_charged_date: null,
        last_charged_amount: null,
      },
    });
    const previous = {
      ...prior,
      consentAt: created,
      status: "cancelled",
      expiredAt: automatic ? expiredAt : undefined,
      cancelledAt: expiredAt,
      checkedAt: ago(5),
      settlementPending: true,
    };
    const request = service.billing.request.bind(service.billing);
    let payments = { paging: { total: 0 }, results: [] };
    service.billing.request = async (path, ...args) => {
      if (path.startsWith("/v1/payments/search?")) {
        assert.equal(
          new URLSearchParams(path.split("?")[1]).get("external_reference"),
          prior.reference,
        );
        return payments;
      }
      return request(path, ...args);
    };
    const blocked = async (extra = {}) =>
      assert.equal(
        (await service.billing.refresh({ ...previous, ...extra }))
          .settlementPending,
        true,
      );
    await blocked({ expiredAt: ago(11) });
    await blocked({ authorizationObserved: true });
    if (!automatic) {
      await blocked({ consentAt: undefined });
      await blocked({ consentAt: ago(60) });
      await blocked({ dispatchState: "prepared" });
    }
    await blocked({ paymentState: "pending" });
    mp.remote.payment_method_id = "account_money";
    await blocked();
    mp.remote.payment_method_id = null;
    payments = { paging: { total: 1 }, results: [{ status: "in_process" }] };
    await blocked();
    payments = { results: [] };
    await blocked();
    payments = { paging: { total: 0 }, results: [] };
    assert.equal(
      (await service.billing.refresh(previous)).settlementPending,
      false,
    );
    if (automatic) {
      await query(
        "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription}',$1::jsonb) WHERE id='store'",
        [previous],
      );
    } else {
      Object.assign(mp.remote, {
        status: "pending",
        date_created: prior.consentAt,
        last_modified: new Date().toISOString(),
      });
      const cancelled = await service.refreshSubscription(actors.vendor, true);
      assert.equal(cancelled.subscription.status, "cancelled");
      assert.equal(!!cancelled.subscription.settlementPending, false);
    }
    mp.nextRemote = {
      ...mp.remote,
      status: "pending",
      id: "sub2",
      init_point:
        "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=sub2",
    };
    const result = await service.startSubscription(
      actors.vendor,
      "crecimiento",
    );
    assert.equal(result.subscription.status, "pending");
    assert.equal(mp.posts, 2);
    assert.equal(mp.puts, automatic ? 0 : 1);
  });

test("admin dashboard separates paid access, expiry, historical receipts and private data", async (t) => {
  const { service, actors, query } = await fixture(t);
  const now = Date.now();
  const until = new Date(now + 86400000).toISOString();
  const approved = { state: "approved", debit: now, until };
  const contract = {
    amount: 1100, planId: "profesional", status: "authorized", paidUntil: until,
    payerEmail: "hidden@example.test", periods: { one: approved, two: {...approved, state:"refunded"} },
  };
  const save = (subscription) => query("UPDATE findi.stores SET auto_private=$1 WHERE id='store'", [
    {subscription, billingHistory:[{amount:1000,periods:{old:approved}}]},
  ]);
  await save(contract);
  await assert.rejects(service.adminOverview(actors.vendor), {code:"ADMIN_REQUIRED"});
  const read = async () => (await service.adminOverview(actors.admin)).stores.find(s=>s.id==="store");
  const result = await read();
  assert.equal(result.billing.plan,"Profesional");
  assert.equal(result.billing.soon,true);
  assert.equal(result.billing.collected,2100);
  const {series} = await service.adminOverview(actors.admin);
  assert.equal(series.length,12);
  assert.equal(series.at(-1).amount,2100);
  assert.equal(series.at(-1).count,2);
  assert.equal(new Set(series.map(m => m.key)).size,12);
  assert.equal(series[0].amount,0);
  assert.equal(result.billing.amount,1100);
  assert.ok(!JSON.stringify(result).includes("hidden@example.test"));
  await save({...contract, paidUntil:undefined, periods:{one:{...approved,until:new Date(now-1000).toISOString()}}});
  assert.equal((await read()).billing.overdue,true);
  await save({status:"cancelled",expiredAt:new Date().toISOString()});
  const {billing}=await read();
  assert.equal(billing.expired,true);
  assert.equal(billing.overdue,false);
  assert.equal(billing.plan,"Gratis");
});

test("MVP benefits enforce paid access, photo caps, feature quotas, statistics and expiry", async (t) => {
  const { service, actors, query } = await fixture(t);
  const a = actors.vendor,
    parts = Array.from({ length: 16 }, () => piece()),
    first = parts[0].id;
  await service.saveParts(a, parts);
  const plan = async (planId, days = 1) =>
    query(
      "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription}',$1::jsonb) WHERE id='store'",
      [
        {
          planId,
          status: "cancelled",
          paidUntil: new Date(Date.now() + days * 86400000).toISOString(),
        },
      ],
    );
  const feature = (i) => service.featurePart(a, parts[i].id, true);
  await assert.rejects(feature(0), { code: "PLAN_REQUIRED" });
  await assert.rejects(service.featurePart(actors.other, first, true), {
    code: "PART_NOT_FOUND",
  });
  const addPhotos = async (n) => {
    for (let i = 0; i < n; i++)
      await query(
        "INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url) VALUES($1,'vendor','store','pieza',$2,false,'photo','thumb')",
        [randomUUID(), first],
      );
  };
  await query(
    "INSERT INTO findi.auto_events(name,resource,created_at) VALUES('view',$1,now()),('call',$1,now()-interval '10 days'),('whatsapp',$1,now()-interval '40 days'),('view',$1,now()-interval '95 days')",
    [first],
  );
  const { today, ...basic } = await service.statistics(a);
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(basic, {
    days: 7,
    totals: { views: 1, calls: 0, whatsapp: 0, appearances: 0, positions: 0, sponsored: 0 },
  });
  assert.equal((await service.statistics(actors.other)).totals.views, 0);
  const checkPhotos = async (n) => {
    assert.equal((await service.part(first)).media.length, n);
    await assert.rejects(
      new AutoMedia(service).upload(
        a,
        "pieza",
        first,
        randomUUID(),
        Buffer.from("test"),
        "image/png",
      ),
      /máximo de fotografías/,
    );
  };
  await addPhotos(1);
  await checkPhotos(1);
  await plan("crecimiento");
  await addPhotos(4);
  await checkPhotos(5);
  for (let i = 0; i < 5; i++) await feature(i);
  await assert.rejects(feature(5), { code: "FEATURE_LIMIT" });
  assert.equal((await service.catalog({ showcase: "1" })).items.length, 0);
  const promoted = (await service.catalog()).items;
  assert.equal(promoted.filter((p) => p.featured).length, 5);
  assert.ok(promoted.slice(0, 5).every((p) => p.featured));
  assert.equal((await service.catalog({ q: "inexistente" })).items.length, 0);
  const stats = await service.statistics(a);
  assert.equal(stats.daily.length, 30);
  assert.equal(stats.parts[0].calls, 1);
  assert.equal(stats.parts[0].whatsapp, 0);
  await plan("profesional");
  await addPhotos(5);
  await checkPhotos(10);
  for (let i = 5; i < 15; i++) await feature(i);
  await assert.rejects(feature(15), { code: "FEATURE_LIMIT" });
  assert.equal((await service.catalog({ showcase: "1" })).items.length, 4);
  await query(
    "UPDATE findi.stores SET auto_status='suspendido' WHERE id='store'",
  );
  assert.equal((await service.catalog({ showcase: "1" })).items.length, 0);
  await query("UPDATE findi.stores SET auto_status='activo' WHERE id='store'");
  await service.saveParts(a, [{ ...parts[14], revision: 1, state: "pausado" }]);
  assert.equal((await service.inventory(a)).sellerPlan.featuredCount, 14);
  await service.saveParts(a, [{ ...parts[14], revision: 2 }]);
  assert.equal((await service.statistics(a)).totals.whatsapp, 1);
  await plan("crecimiento");
  assert.equal(
    (await service.catalog()).items.filter((p) => p.featured).length,
    5,
  );
  const selected = (await service.inventory(a)).parts.filter((p) => p.featured);
  assert.equal(selected.length, 5);
  await service.featurePart(a, selected[0].id, false);
  await feature(15);
  await service.saveParts(
    a,
    Array.from({ length: 85 }, () => piece()),
  );
  await plan("profesional", -1);
  assert.equal(
    (await service.inventory(a)).parts.filter((p) => p.overLimit).length,
    1,
  );
  assert.equal((await service.catalog({ page: 5 })).items.length, 4);
  assert.equal(
    (await service.catalog()).items.filter((p) => p.featured).length,
    0,
  );
  assert.equal((await service.catalog({ showcase: "1" })).items.length, 0);
  assert.equal((await service.statistics(a)).parts, undefined);
  assert.equal(
    (await service.inventory(a)).parts.find((p) => p.id === first).media.length,
    10,
  );
});

test("Business: alternador, herencia, acceso local, venta única y vencimiento", async (t) => {
  const { actors, service, query } = await fixture(t);
  const { branches } = await import("../lib/automotive/branches.js");
  const run = (action, data = {}, actor = actors.vendor) =>
    branches(service, actor, action, { storeId: "store", ...data });
  const p = piece({ name: "Alternador", price: 60000, stock: 2 });
  await service.saveParts(actors.vendor, [p]);
  await assert.rejects(run("list"));
  await query(
    "UPDATE findi.stores SET commune='Maipú',auto_private=$1 WHERE id='store'",
    [{ subscription: { planId: "business", paidUntil: "2099-01-01" } }],
  );
  const [m] = await run("list");
  const create = (name) =>
    run("create", { name, commune: name, city: name, phone: "56912345678" });
  const q = await create("Quilicura"),
    r = await create("Rancagua");
  const patch = async (price, offers) =>
    run("offers", {
      partId: p.id,
      revision: (await run("stock")).find((row) => row.id === p.id).revision,
      price,
      offers,
    });
  const fixed = {
    branchId: q.id,
    stock: 1,
    priceMode: "fixed",
    priceOverrideClp: 55000,
    state: "publicado",
    revision: 0,
  };
  await patch(60000, [
    fixed,
    {
      branchId: r.id,
      stock: 0,
      priceMode: "quote",
      state: "publicado",
      revision: 0,
    },
  ]);
  const catalog = async (params = {}) => (await service.catalog(params)).items;
  const [item] = await catalog();
  assert.equal(item.price, 55000);
  assert.equal(item.offers.length, 2);
  assert.equal(item.fromPrice, true);
  assert.equal((await catalog({ commune: "Maipú" }))[0].price, 60000);
  assert.equal(
    (await catalog({ commune: "Maipú", maxPrice: 55000 })).length,
    0,
  );
  await patch(65000, [{ ...fixed, revision: 1 }]);
  assert.equal((await service.part(p.id)).price, 55000);
  const inv = await run("invite", {
    email: actors.other.email,
    roles: [
      { branchId: q.id, role: "vendedor" },
      { branchId: m.id, role: "analista" },
    ],
  });
  await assert.rejects(run("accept", inv, actors.buyer));
  await assert.rejects(
    run("accept", inv, { ...actors.other, verified: false }),
  );
  await run("accept", inv, actors.other);
  await assert.rejects(run("accept", inv, actors.other));
  const sale = {
    partId: p.id,
    branchId: q.id,
    revision: 2,
    requestId: randomUUID(),
    delta: -1,
    reason: "venta",
  };
  await assert.rejects(
    run("movement", { ...sale, branchId: m.id }, actors.other),
  );
  const results = await Promise.allSettled([
    run("movement", sale, actors.other),
    run("movement", { ...sale, requestId: randomUUID() }, actors.other),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ["fulfilled", "rejected"],
  );
  assert.equal((await run("movement", sale, actors.other)).balance, 0);
  assert.equal((await service.part(p.id)).price, 65000);
  const local = await run(
    "piece",
    { branchId: q.id, piece: piece({ name: "Motor", price: 40000 }) },
    actors.other,
  );
  assert.equal((await service.part(local.id)).offers[0].id, q.id);
  const media = new AutoMedia(service);
  assert.equal(await media.canWrite(actors.other, "pieza", local.id), "store");
  await assert.rejects(media.canWrite(actors.other, "pieza", p.id));
  await assert.rejects(
    run("piece", { branchId: m.id, piece: piece() }, actors.other),
  );
  await run("revoke", { branchId: q.id, uid: actors.other.uid });
  await assert.rejects(media.canWrite(actors.other, "pieza", local.id));
  await assert.rejects(run("stock", { branchId: q.id }, actors.other));
  await patch(70000, [
    {
      branchId: q.id,
      revision: 3,
      stock: 1,
      state: "publicado",
      priceMode: "inherit",
    },
  ]);
  assert.equal((await service.part(p.id)).offers.length, 2);
  await create("Santiago");
  for (const name of ["Renca","Vitacura","Ñuñoa","Providencia","Recoleta"]) await create(name);
  const tenth = await Promise.allSettled([create("Macul"), create("La Florida")]);
  assert.equal(tenth.filter((v) => v.status === "fulfilled").length, 1);
  await assert.rejects(
    run("create", {
      name: "Centro",
      branchId: m.id,
      commune: "Santiago",
      city: "Santiago",
      phone: "56912345678",
    }),
  );
  const pending = await run("invite", {
    email: actors.buyer.email,
    roles: [{ branchId: q.id, role: "encargado" }],
  });
  await query(
    "UPDATE findi.auto_branch_invites SET expires_at=now()-interval '1 hour' WHERE id=$1",
    [pending.id],
  );
  await assert.rejects(run("accept", pending, actors.buyer));
  await run("edit", { branchId: q.id, revision: q.revision, primary: true });
  await query("UPDATE findi.stores SET auto_private='{}' WHERE id='store'");
  assert.equal((await service.part(p.id)).offers[0].id, q.id);
  assert.equal((await service.part(p.id)).offers.length, 1);
  await assert.rejects(run("list"));
});

test("Business HTTP: scopes, invitation replacement, metrics and atomic denials", async (t) => {
  const { actors, service, query } = await fixture(t);
  const api = await localBillingHttp(t, service);
  const vendor = "vendor.yes",
    staff = "buyer.yes";
  const p = piece({ price: 55000 });
  await service.saveParts(actors.vendor, [p]);
  await query("UPDATE findi.stores SET auto_private=$1", [
    { subscription: { planId: "business", paidUntil: "2099-01-01" } },
  ]);
  const [primary] = (await api("inventory/contexts", undefined, vendor)).json
    .data;
  const [foreign] = (await api("inventory/contexts", undefined, "other.yes"))
    .json.data;
  const branchId = primary.branch_id,
    storeId = "store";
  const invite = {
    storeId,
    email: actors.buyer.email,
    roles: [{ branchId, role: "encargado" }],
  };
  const first = await api("inventory/invites", invite, vendor);
  const fresh = await api("inventory/invites", invite, vendor);
  assert.equal(fresh.status, 200);
  assert.equal(
    (await api("invites/accept", first.json.data, staff)).status,
    403,
  );
  assert.equal(
    (await api("invites/accept", fresh.json.data, "buyer.no")).status,
    403,
  );
  assert.equal(
    (await api("invites/accept", fresh.json.data, staff)).status,
    200,
  );
  const get = (path) =>
    api(
      "inventory/" + path + "?storeId=store&branchId=" + branchId,
      undefined,
      staff,
    );
  assert.equal((await get("members")).status, 403);
  assert.equal((await get("stock")).json.data.length, 1);
  assert.equal(
    (
      await api(
        "inventory/stock?storeId=store2&branchId=" + foreign.branch_id,
        undefined,
        staff,
      )
    ).status,
    403,
  );
  const extra = piece({
    name: "Prueba de lote",
    price: 65000,
    offers: [
      {
        branchId,
        revision: 0,
        stock: 2,
        priceMode: "inherit",
        state: "publicado",
      },
    ],
  });
  const invalid = piece({
    offers: [
      {
        branchId: foreign.branch_id,
        revision: 0,
        stock: 1,
        priceMode: "inherit",
        state: "publicado",
      },
    ],
  });
  assert.equal(
    (await api("inventory/parts", { parts: [extra, invalid] }, vendor, "PUT"))
      .status,
    403,
  );
  await assert.rejects(service.part(extra.id));
  assert.equal(
    (await api("inventory/parts", { parts: [extra] }, vendor, "PUT")).status,
    200,
  );
  assert.equal((await service.part(extra.id)).stock, 2);
  const endpoint = "inventory/parts/" + p.id + "/offers";
  const offer = {
    branchId,
    revision: 1,
    stock: 7,
    state: "publicado",
    priceMode: "inherit",
  };
  const batch = {
    storeId,
    branchId,
    revision: 1,
    offers: [offer, { ...offer, branchId: foreign.branch_id }],
  };
  for (const key of [vendor, staff])
    assert.equal((await api(endpoint, batch, key, "PATCH")).status, 403);
  assert.equal((await service.part(p.id)).stock, 1);
  assert.equal(
    (
      await api(
        endpoint,
        { ...batch, offers: [offer], price: 1 },
        staff,
        "PATCH",
      )
    ).status,
    403,
  );
  for (const change of [{city:"Santiago"},{name:"Nuevo nombre"},{address:"Calle 123"}]) {
    const response=await api("inventory/branches/" + branchId,
      {storeId,revision:1,...change},staff,"PATCH");
    assert.equal(response.status,400);
  }
  assert.equal(
    (
      await api(
        "inventory/branches/" + branchId,
        { storeId, revision: 1, hours: "9 a 18" },
        staff,
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await api("events", {
        name: "call",
        resource: p.id,
        branchId: foreign.branch_id,
      })
    ).status,
    400,
  );
  assert.equal(
    (await api("events", { name: "view", resource: p.id })).status,
    200,
  );
  assert.equal(
    (await api("events", { name: "call", resource: p.id, branchId })).status,
    200,
  );
  const metrics = (await get("metrics")).json.data;
  assert.equal(metrics.length, 1);
  assert.equal(metrics[0].calls, 1);
  assert.equal(metrics[0].views, 0);
  assert.equal((await service.statistics(actors.vendor)).totals.views, 1);
  assert.equal(
    (
      await api(
        "inventory/branches/" + branchId + "/members/buyer",
        { storeId },
        vendor,
        "DELETE",
      )
    ).status,
    200,
  );
  assert.equal((await get("stock")).status, 403);
  assert.equal((await get("metrics")).status, 403);
  const info = await query(
    "SELECT reason FROM findi.auto_audit WHERE action LIKE 'branch_%'",
  );
  assert.ok(!JSON.stringify(info.rows).includes(fresh.json.data.token));
});

test("Territories: all Chilean communes, registration, profile, branches and public location filters", async t=>{
 const {service,query,actors}=await fixture(t);
 const api=await localBillingHttp(t,service);
 const config=(await api("config")).json.data;
 assert.equal(config.communes.length,346);
 assert.equal(new Set(config.territories.map(t=>t.region)).size,16);
 assert.equal(new Set(config.communes).size,346);
 const first={region:"La Araucanía",commune:"Temuco",city:"Labranza"};
 assert.ok(config.territories.find(t=>t.commune===first.commune).cities.includes(first.city));
 const actor=actors.buyer;
 await assert.rejects(service.registerBusiness(actor,business({...first,region:"Atacama"})),{code:"FIELDS_REQUIRED"});
 const {storeId}=await service.registerBusiness(actor,business(first));
 await approve(service,actors);
 const saved=(await service.inventory(actor)).store;
 const location=({region,commune,city})=>({region,commune,city});
 assert.deepEqual(location(saved),first);
 const part=piece({price:50000});
 await service.saveParts(actor,[part]);
 assert.deepEqual(location((await service.part(part.id)).offers[0]),first);
 const second={region:"Los Lagos",commune:"Puerto Montt",city:"Alerce"};
 const profile={...business(second),revision:saved.revision};
 await assert.rejects(service.saveProfile(actor,{...profile,region:first.region}),{code:"FIELDS_REQUIRED"});
 await assert.rejects(service.saveProfile(actor,profile),{code:"FIELDS_REQUIRED"});
 assert.deepEqual(location((await service.inventory(actor)).store),first);
 await query("UPDATE findi.stores SET region=$2,commune=$3,city=$4 WHERE id=$1",[storeId,second.region,second.commune,second.city]);
 assert.deepEqual(location((await service.inventory(actor)).store),second);
 assert.deepEqual(location(await service.store(storeId)),second);
 assert.deepEqual(location((await service.part(part.id)).offers[0]),second);
 assert.equal((await service.catalog(first)).items.length,0);
 assert.equal((await service.catalog({...second,city:"alerce"})).items.length,1);
 await query("UPDATE findi.stores SET auto_private=$2 WHERE id=$1",[storeId,{subscription:{planId:"business",paidUntil:"2099-01-01"}}]);
 const {branches}=await import("../lib/automotive/branches.js");
 const local={storeId,name:"Sur",phone:"56912345678",...first};
 await assert.rejects(branches(service,actor,"create",{...local,region:"Maule"}),{code:"FIELDS_REQUIRED"});
 const b=await branches(service,actor,"create",local);
 assert.deepEqual(location(b),first);
 await branches(service,actor,"offers",{storeId,partId:part.id,revision:1,offers:[{branchId:b.id,stock:1,revision:0,state:"publicado",priceMode:"fixed",priceOverrideClp:40000}]});
 assert.equal((await service.catalog({...second,maxPrice:41000})).items.length,0);
 assert.equal((await service.catalog({...first,maxPrice:41000})).items[0].price,40000);
 const custom={region:"Los Ríos",commune:"Valdivia",city:"Niebla"};
 await branches(service,actor,"edit",{storeId,branchId:b.id,revision:b.revision,...custom});
 assert.deepEqual(location((await service.catalog(custom)).items[0].store),custom);
});

test("Básica solo permite el checkout alojado con la prueba activa", async () => {
  const config = { collector: "1", application: "2", mode: "both" };
  const service = new AutoService(null, new MercadoPagoBilling("test", fetch, config), true);
  const basic = () => service.sellerPlans().find(p => p.id === "basica");
  assert.equal(basic(), undefined);
  await assert.rejects(service.startSubscription({ email: "test@example.com" }, "basica"), /habilitado/);
  config.basicTestEnabled = true;
  assert.equal(basic().monthlyClp, 1100);
  assert.equal(basic().available, true);
  assert.equal(basic().publicKey, undefined);
  config.mode = "card";
  assert.equal(basic(), undefined);
});

test("Admin traffic: consent, access, bots, distinct Chilean periods and cleanup",async t=>{
  const { periods, pruneTraffic } = await import("../lib/automotive/traffic.js");
  assert.deepEqual(periods(new Date("2027-02-01T01:00:00Z")), {day:"2027-01-31",week:"2027-01-25",month:"2027-01-01"});
  const {service,actors,query}=await fixture(t);
  const p=piece();
  await service.saveParts(actors.vendor,[p]);
  const app=createAutoApp(service,async uid=>({uid,email:uid+"@example.test",email_verified:true}),undefined,undefined,"x".repeat(64));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port+"/api/auto/";
  const read=uid=>fetch(base+"admin/traffic",{headers:uid?{Authorization:"Bearer "+uid}:{}});
  const post=(body={},ip="192.0.2.11",agent="Mozilla/5.0")=>fetch(base+"traffic",{
    method:"POST",headers:{"Content-Type":"application/json","User-Agent":agent,"X-Forwarded-For":ip},
    body:JSON.stringify({page:"inicio",consent:"visits-v1",...body})});
  assert.equal((await read()).status,401);
  assert.equal((await read("buyer")).status,403);
  assert.equal((await post({consent:false})).status,400);
  assert.equal((await post({page:"/cuenta?email=secret"})).status,400);
  await post({},undefined,"Googlebot");
  await post();
  await post({page:"piezas",part:p.id},"192.0.2.11, 192.0.2.99");
  await post({page:"buscar"},"2001:db8::1");
  await post({page:"buscar"},"2001:db8:0:0:0:0:0:1");
  const report=(await (await read("admin")).json()).data;
  assert.equal(report.series.length,30);
  assert.equal(report.series.at(-1).visitors,2);
  assert.equal(report.totals.length,3);
  for(const row of report.totals) assert.deepEqual([row.views,row.visitors],[4,2]);
  assert.equal(report.pages[0].page,"buscar");
  assert.equal(report.parts[0].id,p.id);
  const tokens=(await query("SELECT token FROM findi.auto_traffic_unique")).rows;
  assert.equal(new Set(tokens.map(t=>t.token)).size,6);
  assert.ok(tokens.every(t=>/^[a-f0-9]{64}$/.test(t.token)&&!JSON.stringify(report).includes(t.token)));
  await query("UPDATE findi.auto_traffic_unique SET starts=starts-100");
  await query("UPDATE findi.auto_traffic_daily SET day=day-100");
  await query("UPDATE findi.auto_traffic_pages SET day=day-100");
  await pruneTraffic(service);
  for(const name of ["unique","daily","pages"])
    assert.equal((await query("SELECT * FROM findi.auto_traffic_"+name)).rows.length,0);
});

test("Resend queues verification events atomically, retries once with the same key and keeps private evidence out", async t => {
  const { service, actors, query } = await fixture(t);
  const previous = { ...process.env };
  t.after(() => {
    for (const k of ["TROVIO_RESEND_ENABLED", "TROVIO_REVIEW_EMAIL", "TROVIO_RESEND_API_KEY"]) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  });
  process.env.TROVIO_RESEND_ENABLED = "true";
  process.env.TROVIO_REVIEW_EMAIL = actors.admin.email;
  process.env.TROVIO_RESEND_API_KEY = "test-only";
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    sent.push({ key: init.headers["Idempotency-Key"], ...JSON.parse(init.body) });
    return sent.length === 1 ? new Response("", {status:429}) : Response.json({id:randomUUID()});
  });
  const {storeId} = await service.registerBusiness(actors.buyer, business());
  await approve(service,actors);
  await service.adminStore(actors.admin,storeId,{state:"suspendido",reason:"private123"});
  assert.deepEqual(await dispatchOutbox(service,true), {sent:2,failed:1});
  await query("UPDATE findi.auto_outbox SET available_at=now() WHERE state='fallido'");
  assert.deepEqual(await dispatchOutbox(service), {sent:1,failed:0});
  assert.deepEqual(await dispatchOutbox(service), {sent:0,failed:0});
  assert.equal(sent[0].key, sent[3].key);
  assert.deepEqual(sent[0].to,[actors.admin.email]);
  assert.ok(sent.slice(1,3).every(m => m.to[0] === actors.buyer.email));
  assert.ok(sent.every(m => m.html.includes("https://trovio.cl") && m.text.length>50));
  assert.doesNotMatch(JSON.stringify(sent), /private123|TRV-|12345678-5|test-only/);
  assert.equal((await query("SELECT count(*)::int AS n FROM findi.auto_outbox WHERE provider_id IS NOT NULL")).rows[0].n,3);
});

test("Trovio account templates use Firebase actions, authenticated recipients, cooldown and generic recovery", async t => {
  const { accountMail } = await import("../lib/automotive/account-mail.js");
  const { service, actors, query } = await fixture(t);
  const previous = { ...process.env };
  t.after(() => {
    for(const k of ["TROVIO_RESEND_ENABLED","TROVIO_RESEND_API_KEY"])
      if(previous[k] === undefined) delete process.env[k]; else process.env[k] = previous[k];
  });
  process.env.TROVIO_RESEND_ENABLED="true";
  process.env.TROVIO_RESEND_API_KEY="test";
  const actor={...actors.buyer,verified:false}, sent=[];
  const action="https://cotizapp-d71c8.firebaseapp.com/__/auth/action?mode=";
  let target;
  const auth={
    getUser:async uid=>({email:actors[uid].email}),
    getUserByEmail:async email=>{
      if(email!==actor.email) throw Object.assign(Error(),{code:"auth/user-not-found"});
      return {email};
    },
    generateEmailVerificationLink:async (_,settings)=>{target=settings.url;return action+"verifyEmail&oobCode=privateCode";},
    generatePasswordResetLink:async ()=>action+"resetPassword&oobCode=privateCode",
  };
  const send=async (meta,content)=>{sent.push({...meta,...content});return randomUUID()};
  const verify=()=>accountMail(service,{email:actors.other.email,next:"//example.test"},actor,auth,send);
  await verify();
  assert.equal(target,"https://trovio.cl/verificar-correo?next=%2Fcuenta");
  await assert.rejects(verify(),{code:"MAIL_COOLDOWN"});
  const reset=email=>accountMail(service,{email},undefined,auth,send);
  assert.deepEqual(await reset(actor.email),await reset("unknown@example.test"));
  assert.equal(sent.length,2);
  assert.match(sent[0].html,/verifyEmail&amp;oobCode=privateCode/);
  assert.match(sent[1].html,/resetPassword&amp;oobCode=privateCode/);
  assert.ok(sent.every(m=>m.email===actor.email && m.html.includes("trovio-icon") &&
    m.text.includes("privateCode") && !/%EMAIL%|%LINK%/.test(m.html)));
  const rows=(await query("SELECT * FROM findi.auto_outbox WHERE payload->>'kind'='account_mail'")).rows;
  assert.equal(rows.filter(r=>r.state==='enviado').length,2);
  assert.doesNotMatch(JSON.stringify(rows),/privateCode|example.test/);
});

test("correction requests are disabled, rejection emails the owner, and obsolete correction jobs are cancelled",async t=>{
  const {service,actors,query}=await fixture(t);
  const previous={...process.env};
  t.after(()=>{for(const k of ["TROVIO_RESEND_ENABLED","TROVIO_REVIEW_EMAIL"])
    if(previous[k]===undefined) delete process.env[k]; else process.env[k]=previous[k];});
  const a=actors.buyer;
  await service.registerBusiness(a,business());
  await storePhotos(service,a);
  await service.notice(service.pool,"old-correction",a.email,"old",{kind:"verification",event:"corregir"});
  await dispatchOutbox(service,true);
  assert.equal((await query("SELECT state FROM findi.auto_outbox WHERE event_key='old-correction'")).rows[0].state,"cancelado");
  process.env.TROVIO_RESEND_ENABLED="true";
  process.env.TROVIO_REVIEW_EMAIL=actors.admin.email;
  {
    const r=await requestReview(service,a,{method:"video"});
    await decide(service,actors.admin,{...r,action:"revision",senderChecked:true,receivedAt:new Date().toISOString()});
    await assert.rejects(decide(service,actors.admin,{id:r.id,action:"corregir",reason:"Revisa los datos"}), /Acción de verificación no disponible/);
    assert.equal((await reviews(service,a)).items[0].status,"revision");
    await decide(service,actors.admin,{id:r.id,action:"rechazado",reason:"Revisa los datos"});
    assert.equal((await reviews(service,a)).items[0].reason,"Revisa los datos");
  }
  const rows=(await query("SELECT email,payload FROM findi.auto_outbox WHERE state='pendiente'")).rows;
  assert.deepEqual(rows.filter(r=>r.email===a.email).map(r=>r.payload.event),["rechazado"]);
  assert.equal(rows.filter(r=>r.email===actors.admin.email && r.payload.event==="solicitud").length,1);
});

test("Early subscription requires consent and does not confer a badge", async t=>{
  const {service,actors,query}=await fixture(t);
  const a=actors.vendor;
  const mp=provider(service);
  const old=process.env.TROVIO_RESEND_ENABLED;
  process.env.TROVIO_RESEND_ENABLED="true";
  t.after(()=>{if(old===undefined) delete process.env.TROVIO_RESEND_ENABLED;else process.env.TROVIO_RESEND_ENABLED=old;});
  await query("UPDATE findi.stores SET auto_verified_at=NULL WHERE id='store'");
  assert.equal((await service.inventory(a)).sellerPlan.id,"gratis");
  await service.saveParts(a,[piece({state:"borrador"})]);
  await assert.rejects(service.startSubscription(a,"crecimiento"),{code:"VERIFICATION_CONSENT_REQUIRED"});
  assert.equal(mp.posts,0);
  const start=await service.startSubscription(a,"crecimiento",undefined,a.email,true);
  assert.equal(start.subscription.agreement.beforeVerification,true);
  assert.match(start.subscription.agreement.copy.join(" "),/no garantiza la aprobación/);
  await assert.rejects(service.startSubscription(a,"crecimiento"),{code:"VERIFICATION_CONSENT_REQUIRED"});
  assert.equal(mp.posts,1);
  mp.remote.status="authorized";
  mp.add(1,1);
  await service.refreshSubscription(a);
  await service.refreshSubscription(a);
  const inventory=await service.inventory(a);
  assert.equal(inventory.sellerPlan.id,"crecimiento");
  assert.equal(inventory.store.verified,false);
  await service.saveParts(a,[piece()]);
  const mails=(await query("SELECT email,payload FROM findi.auto_outbox WHERE payload->>'kind'='contract'")).rows;
  assert.equal(mails.length,1);
  assert.equal(mails[0].email,a.email);
  assert.deepEqual(mails[0].payload.copy,start.subscription.agreement.copy);
  const {sendContract}=await import("../lib/automotive/resend.js");
  const secret=process.env.TROVIO_RESEND_API_KEY;
  t.after(()=>{if(secret===undefined) delete process.env.TROVIO_RESEND_API_KEY; else process.env.TROVIO_RESEND_API_KEY=secret;});
  process.env.TROVIO_RESEND_API_KEY="test-only";
  await sendContract({...mails[0],id:randomUUID(),subject:"Confirmación"},async(_,req)=>{
    const body=JSON.parse(req.body);
    assert.deepEqual(body.to,[a.email]);
    for(const message of [body.html,body.text]){
      assert.match(message,/Retracto, devoluciones y reclamos/);
      assert.match(message,/Elijo contratar antes/);
      assert.match(message,/9.990/);
    }
    return Response.json({id:"fixture"});
  });
});

test("Search rotation keeps pages stable, excludes own impressions and measures sponsored results", async (t) => {
  const { service, query, actors } = await fixture(t);
  const first = piece({ partNumber: "ABC123" });
  await service.saveParts(actors.vendor, [
    first,
    ...Array.from({ length: 26 }, () => piece()),
  ]);
  await service.saveParts(actors.other, [piece({ name: "ABC123 alternador" })]);
  await query(
    "UPDATE findi.stores SET auto_private=jsonb_set(auto_private,'{subscription}',$1::jsonb)",
    [
      {
        planId: "profesional",
        paidUntil: new Date(Date.now() + 86400000).toISOString(),
      },
    ],
  );
  await service.featurePart(actors.vendor, first.id, true);
  const q = { rotation: Date.now() - 1000 + "-abc", q: "foco" };
  const a = await service.catalog(q);
  assert.equal(a.items.length, 24);
  assert.equal(a.items[0].id, first.id);
  assert.equal(a.items[0].sponsored, true);
  assert.equal((await service.statistics(actors.vendor)).totals.appearances, 0);
  const b = await service.catalog(q, { exclude: "store" });
  assert.deepEqual(a, b);
  assert.equal((await service.statistics(actors.vendor)).totals.appearances, 0);
  const server = createAutoApp(service, async () => null).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const post = (consent) =>
    fetch(
      "http://127.0.0.1:" +
        server.address().port +
        "/api/auto/catalog?" +
        new URLSearchParams(q),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent,
          positions: [1, 1, 1],
          sponsored: 9000,
        }),
      },
    );
  assert.equal((await post("no")).status, 400);
  assert.equal((await service.statistics(actors.vendor)).totals.appearances, 0);
  const response = await post("visits-v1");
  assert.equal(response.status, 200);
  const c = (await response.json()).data;
  const next = await service.catalog({ ...q, page: 2 }, { exclude: "" });
  assert.equal(new Set([...c.items, ...next.items].map((x) => x.id)).size, 27);
  assert.equal(next.hasMore, false);
  const stats = await service.statistics(actors.vendor);
  assert.equal(stats.totals.appearances, 27);
  assert.equal(stats.totals.positions, 378);
  assert.equal(stats.totals.sponsored, 1);
  assert.equal(stats.parts.find((p) => p.id === first.id).positions, 1);
  assert.deepEqual((await service.catalog(q)).items, a.items);
  assert.equal((await service.catalog({ q: "ABC123" })).items[0].id, first.id);
  assert.ok(
    (await service.catalog({ ...q, sort: "price" })).items.every(
      (x) => !x.sponsored,
    ),
  );
});

test("Support inbox routes contact forms only to admins, preserves history and audits status changes", async t => {
  const {service,query,actors}=await fixture(t);
  const {legalVersion}=await import("../lib/automotive/terms.js");
  const app=createAutoApp(service,async uid=>({uid,email:uid+"@example.test",email_verified:true}));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await new Promise(resolve=>server.once("listening",resolve));
  const request=(path,token="",method="GET",data)=>fetch("http://127.0.0.1:"+server.address().port+"/api/auto/"+path,{
    method,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(data)
  });
  const msg={id:randomUUID(),name:"Alicia",email:"ALICIA@example.test",topic:"Cuenta y acceso",
    message:"Mi cuenta está bloqueada.\n¿Cómo recupero el acceso?",consentVersion:legalVersion};
  const send=(override={})=>request("support","","POST",{...msg,...override});
  assert.equal((await send({consentVersion:null})).status,400);
  assert.equal((await send({kind:"part",consentVersion:null})).status,400);
  assert.equal((await send({topic:"no válido"})).status,400);
  assert.equal((await send({message:"hola"})).status,400);
  const reference=msg.id.slice(0,8).toUpperCase();
  for(let n=0;n<2;n++)assert.deepEqual((await (await send()).json()).data,{reference});
  assert.equal((await send({name:"Cambio"})).status,409);
  const inbox="admin/support";
  const patch=(state,token="admin")=>request(inbox+"/"+msg.id,token,"PATCH",{state});
  assert.equal((await request(inbox)).status,401);
  assert.equal((await request(inbox,"buyer")).status,403);
  assert.equal((await patch("resuelto","vendor")).status,403);
  assert.equal((await patch("otro")).status,400);
  await service.report(actors.buyer,{resource:"Soporte",message:"Reporte de una pieza"});
  const overview=await service.adminOverview(actors.admin);
  assert.equal(overview.support.pending,1);
  assert.equal(overview.reports.length,1);
  assert.equal(overview.reports[0].reporter_id,"buyer");
  const list=async query=>(await (await request(inbox+query,"admin")).json()).data;
  const result=await list("?q="+reference);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].data.message,msg.message);
  assert.equal(result.items[0].data.email,"alicia@example.test");
  assert.equal((await patch("resuelto")).status,200);
  assert.equal((await patch("resuelto")).status,409);
  assert.deepEqual(await list("?summary=1"),{pending:0});
  assert.equal((await list("?state=resuelto")).items.length,1);
  assert.equal((await patch("recibido")).status,200);
  assert.equal((await query("SELECT * FROM findi.auto_audit WHERE resource=$1",[msg.id])).rows.length,2);
  await query(`INSERT INTO findi.auto_reports(id,data)
    SELECT gen_random_uuid(),'{"resource":"Soporte","message":"Antiguo"}'::jsonb FROM generate_series(1,105)`);
  assert.equal((await list("")).more,true);
  assert.equal((await list("?page=6")).items.length,6);
  assert.equal((await list("?q=alicia")).items.length,1);
});

test("pilot privacy requests restrict access atomically and preserve an existing suspension", async t => {
  const {service, actors, query} = await fixture(t);
  const vendor = actors.vendor;
  assert.ok((await service.export(vendor)).inventory);
  const audit = service.audit.bind(service);
  service.audit = async () => { throw Error("audit unavailable"); };
  await assert.rejects(service.deletion(vendor), /audit unavailable/);
  const state = async () => (await query("SELECT auto_status,processing_blocked FROM findi.stores s JOIN findi.users u ON u.id=s.owner_id WHERE s.id='store'")).rows[0];
  assert.equal((await state()).auto_status, "activo");
  service.audit = audit;
  await Promise.all([service.deletion(vendor), service.deletion(vendor)]);
  assert.deepEqual(await state(), {auto_status:"pausado",processing_blocked:true});
  assert.equal((await service.account(vendor)).status, "restringida");
  assert.ok((await service.export(vendor)).inventory);
  const reports = await query("SELECT id FROM findi.auto_reports WHERE reporter_id='vendor' AND data->>'kind'='account_deletion'");
  assert.equal(reports.rows.length, 1);
  await query("UPDATE findi.stores SET auto_status='suspendido' WHERE id='store2'");
  await service.deletion(actors.other);
  assert.equal((await query("SELECT auto_status FROM findi.stores WHERE id='store2'")).rows[0].auto_status,"suspendido");
});

test("fraud reports bind public targets, keep images private and allow manual suspension", async t=>{
  const {service,actors}=await fixture(t);
  const server=createAutoApp(service,async uid=>({uid,email:uid+'@example.test',email_verified:true})).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const call=(path,uid,body,method=body?'POST':'GET')=>fetch('http://127.0.0.1:'+server.address().port+'/api/auto'+path,{
    method,headers:{Authorization:'Bearer '+uid,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const part=piece();
  await service.saveParts(actors.vendor,[part]);
  const photo='data:image/png;base64,'+(await sharp({create:{width:440,height:330,channels:3,background:'blue'}}).png().toBuffer()).toString('base64');
  const body={kind:'fraud',target:'piezas',targetId:part.id,storeId:'store2',message:'Transferencia sospechosa',photos:[photo],consent:true};
  for(const bad of [{photos:[photo,photo,photo,photo]},{photos:['data:image/png;base64,YQ==']},{consent:false},{targetId:randomUUID()}]){
    const response=await call('/reports','buyer',{...body,...bad});
    assert.ok([400,404,422].includes(response.status),String(response.status));
  }
  assert.equal((await call('/reports','buyer',body)).status,200);
  assert.equal((await call('/reports','buyer',{...body,target:'negocios',targetId:'store',photos:[]})).status,200);
  const reports=(await (await call('/admin','admin')).json()).data.reports;
  assert.equal(reports.length,2);
  const r=reports.find(x=>x.data.photoCount===1);
  assert.equal(r.data.storeId,'store');
  assert.equal(r.data.evidence,undefined);
  const path='/admin/reports/'+r.id;
  for(const user of ['vendor','buyer']) assert.equal((await call(path+'/evidence',user)).status,403);
  const img=(await (await call(path+'/evidence','admin')).json()).data[0];
  assert.equal((await sharp(Buffer.from(img,'base64')).metadata()).format,'webp');
  assert.ok(await service.part(part.id));
  assert.equal((await call('/admin/stores/store','admin',{state:'suspendido',reason:'Revisión de antecedentes'},'PUT')).status,200);
  await assert.rejects(service.part(part.id),{code:'PART_NOT_FOUND'});
  assert.equal((await call(path,'admin',{},'PATCH')).status,200);
  assert.equal((await service.adminOverview(actors.admin)).reports.find(x=>x.id===r.id).state,'resuelto');
});

test("mixed catalog links only matching public parts to their own car and keeps loose stock independent", async t => {
  const {service, actors} = await fixture(t);
  const car = {id: randomUUID(), make: "Toyota", model: "Yaris", year: 2014, state: "publicado"};
  const other = {...car, id: randomUUID()};
  await service.saveDonor(actors.vendor, car);
  await service.saveDonor(actors.vendor, other);
  const left = piece({donorId:car.id, name:"Foco izquierdo", price:15000, partNumber:"OEM942"});
  const right = piece({donorId:car.id, name:"Foco derecho", price:21000});
  const loose = piece({name:"Foco izquierdo",price:9000});
  const radiator = piece({name:"Radiador",donorId:car.id});
  const hidden = piece({name:"Parabrisas",donorId:other.id,state:"borrador"});
  await service.saveParts(actors.vendor,[left,right,loose,radiator,hidden]);
  await service.pool.query("INSERT INTO findi.auto_media(id,owner_id,store_id,target_type,target_id,private,url,thumbnail_url) VALUES($1,'vendor','store','auto',$2,false,$3,$3)",[randomUUID(),car.id,'/qa/auto.webp']);
  const results = await service.catalog({q:"farol yaris",sort:"price"});
  assert.equal(results.items.find(p=>p.id===left.id).donorPhoto.url,'/qa/auto.webp');
  assert.equal((await service.part(left.id)).details.usage,'Usada');
  assert.equal((await service.part(loose.id)).donorPhoto,null);
  assert.deepEqual(results.items.map(p=>p.id),[loose.id,left.id,right.id]);
  assert.deepEqual(results.donors.map(d=>d.id),[car.id]);
  assert.equal(results.donors[0].part_count,3);
  assert.equal((await service.catalog({q:"OEM942"})).donors[0].id,car.id);
  assert.equal((await service.catalog({q:"foco",maxPrice:10000})).donors.length,0);
  assert.equal((await service.catalog({q:"Yaris",condition:"nuevo"})).donors.length,0);
  assert.equal((await service.catalog({q:"parabrisas"})).donors.length,0);
  assert.equal((await service.catalog({q:"Toyota",year:2014})).donors.length,2);
  assert.equal((await service.catalog({q:"foco",storeId:"store2"})).donors.length,0);
  assert.equal((await service.catalog({q:"foco",year:2013})).donors.length,0);
  const {publicPages} = await import("../lib/automotive/pages.js");
  const app = createAutoApp(service, async () => { throw Error("Anonymous"); });
  app.use(publicPages(service));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  const html = await (await fetch(base + "/buscar?q=foco")).text();
  for (const id of [left.id,right.id,loose.id,car.id]) assert.ok(html.includes(id), id);
  for (const id of [hidden.id,other.id,radiator.id]) assert.ok(!html.includes(id), id);
  const detail = await service.donor(car.id);
  assert.deepEqual(new Set(detail.parts.map(p=>p.id)),new Set([left.id,right.id,radiator.id]));
  assert.equal(detail.hasMoreParts,false);
  assert.deepEqual((await service.donor(other.id)).parts,[]);
  const batch = Array.from({length:23},(_,i)=>piece({name:'Bisagra '+i,donorId:car.id}));
  await service.saveParts(actors.vendor,batch);
  const first = await service.donor(car.id);
  assert.equal(first.parts.length,24);
  assert.equal(first.listedParts.length,26);
  assert.ok(!first.listedParts.some(p=>p.id===hidden.id));
  assert.deepEqual((await service.part(left.id)).listedParts,first.listedParts);
  assert.equal(first.hasMoreParts,true);
  const next = await service.catalog({donorId:car.id,page:2});
  assert.equal(next.items.length,2);
  assert.equal(new Set([...first.parts,...next.items].map(p=>p.id)).size,26);
  assert.equal(next.hasMore,false);
  await service.saveDonor(actors.vendor,{...car,revision:1,state:"archivado",archiveParts:true});
  const after = await service.catalog({q:"foco"});
  assert.deepEqual(after.items.map(p=>p.id),[loose.id]);
  assert.deepEqual(after.donors,[]);
  await assert.rejects(service.donor(car.id),{code:"DONOR_NOT_FOUND"});
});

test("Shared branches: production gates, reservation, local stock and one listing per company", async t => {
  const { service, actors } = await fixture(t);
  const { branches } = await import("../lib/automotive/branches.js");
  const closed = new AutoService(service.pool);
  for (const action of ["create", "invite", "accept", "list", "members", "stock", "metrics", "revoke", "cancel", "edit", "role", "piece", "offers", "movement"])
    await assert.rejects(branches(closed, actors.vendor, action, {storeId:"store"}), {code:"BRANCH_COMING_SOON"});
  await service.adminStore(actors.admin,"store",{founder:true, reason:"Local test"});
  assert.deepEqual((await closed.account(actors.vendor)).contexts, []);
  assert.ok(await closed.inventory(actors.vendor));
  await assert.rejects(closed.saveParts(actors.vendor,[{...piece(),offers:[]}]),{code:"BRANCH_COMING_SOON"});
  await assert.rejects(closed.adminStore(actors.admin,"store",{branchId:randomUUID(),suspended:true,reason:"Local test"}),{code:"BRANCH_COMING_SOON"});
  const run = (action, body={}, actor=actors.vendor) =>
    branches(service, actor, action, {storeId:"store", ...body});
  const [main] = await run("list");
  assert.equal(main.branchLimit,2);
  const local = {name:"Quilicura",commune:"Quilicura",city:"Quilicura",phone:"56912345678"};
  const second = await run("create",local);
  await assert.rejects(run("create",{...local,name:"Centro"}), {code:"BRANCH_LIMIT"});
  const invite = (a,b) => run("invite",{email:a.email, roles:[{branchId:b.id,role:"encargado"}]});
  const pending = await invite(actors.other,main);
  await assert.rejects(invite(actors.buyer,main),{code:"BRANCH_SEAT_LIMIT"});
  await run("accept",pending,actors.other);
  await assert.rejects(invite(actors.buyer,main),{code:"BRANCH_SEAT_LIMIT"});
  await run("accept",await invite(actors.buyer,second),actors.buyer);
  const draft = piece({state:"borrador"});
  await service.saveParts(actors.vendor,[draft]);
  const p = piece({stock:3});
  await run("piece",{branchId:main.id,piece:p},actors.other);
  const remote = () => run("stock",{branchId:second.id},actors.buyer);
  const [card] = await remote();
  assert.equal(card.id,p.id);
  assert.equal(card.offers,null);
  assert.ok(!(await remote()).some(row=>row.id===draft.id));
  const offer = {branchId:second.id,priceMode:"inherit",state:"publicado",stock:2,revision:0};
  const save = () => run("offers",{branchId:second.id,partId:p.id,revision:card.revision,offers:[offer]},actors.buyer);
  await save();
  await assert.rejects(save(),{code:"BRANCH_CONFLICT"});
  assert.deepEqual((await remote())[0].offers.map(o=>o.stock),[2]);
  assert.deepEqual((await service.part(p.id)).offers.map(o=>o.stock).sort(),[2,3]);
  assert.equal((await service.inventory(actors.vendor)).sellerPlan.activeCount,1);
  await assert.rejects(run("stock",{branchId:main.id},actors.buyer),{code:"BRANCH_ACCESS"});
});

test("Shared branches: growth plan, secondary creation and central restocking", async t => {
  const { service, actors, query } = await fixture(t);
  const { branches } = await import("../lib/automotive/branches.js");
  await query("UPDATE findi.stores SET auto_private=$1 WHERE id='store'",
    [{subscription:{planId:"crecimiento",paidUntil:"2099-01-01"}}]);
  const run = (action, body={}) => branches(service, actors.vendor, action, {storeId:"store", ...body});
  const [main] = await run("list");
  assert.equal(main.branchLimit,3);
  const create = name => run("create",{name,commune:name,city:name,phone:"56912345678"});
  const second = await create("Quilicura");
  const third = await create("Macul");
  await assert.rejects(create("Providencia"),{code:"BRANCH_LIMIT"});
  const p = piece({stock:4});
  await run("piece",{branchId:second.id,piece:p});
  assert.deepEqual((await service.part(p.id)).offers.map(o=>o.id),[second.id]);
  const [row] = await run("stock");
  const mainOffer = row.offers.find(o=>o.branch_id===main.id);
  assert.equal(mainOffer.stock,0);
  await run("offers",{partId:p.id,revision:row.revision,offers:[
    {branchId:main.id,stock:2,state:"publicado",priceMode:"inherit",revision:mainOffer.revision},
    {branchId:third.id,stock:3,state:"publicado",priceMode:"inherit",revision:0}
  ]});
  assert.deepEqual((await service.part(p.id)).offers.map(o=>o.stock).sort(),[2,3,4]);
  assert.equal((await service.inventory(actors.vendor)).sellerPlan.activeCount,1);
});

test("Business hides GPS, address and WhatsApp immediately even during phone review",async t=>{
  const {service,actors,query}=await fixture(t);
  const a=actors.buyer;
  service.branchManagementEnabled=false;
  const {storeId}=await service.registerBusiness(a,business({publicAddress:true,whatsapp:true}));
  await assert.rejects(service.saveProfile(a,{revision:(await service.inventory(a)).store.revision,name:'Otra',phone:business().phone}),/contacta a Trovio/);
  await storePhotos(service,a);
  await approve(service,actors);
  const p=piece();
  await service.saveParts(a,[p]);
  await query("UPDATE findi.stores SET auto_private=auto_private || $2::jsonb WHERE id=$1",[storeId,{subscription:{planId:'business',paidUntil:'2099-01-01'}}]);
  assert.deepEqual((await service.part(p.id)).offers[0].location,business().location);
  const old=(await service.inventory(a)).store;
  await service.saveProfile(a,{revision:old.revision,phone:'56987654321',publicAddress:false,whatsapp:false});
  const own=(await service.inventory(a)).store;
  assert.equal(own.private.pendingIdentity.phone,'56987654321');
  assert.deepEqual(own.private.location,business().location);
  for(const item of [await service.store(storeId),await service.part(p.id),await service.catalog({storeId})]){
    assert.doesNotMatch(JSON.stringify(item),/Calle de prueba 123|-33[.]45|-70[.]66/);
  }
  assert.equal((await service.part(p.id)).offers[0].whatsapp,null);
  assert.equal((await service.store(storeId)).profile.whatsapp,false);
});

test("pending privacy migration withdraws only explicitly revoked permissions",async t=>{
  const {service,actors,query,db}=await fixture(t);
  const {storeId}=await service.registerBusiness(actors.buyer,business({publicAddress:true,whatsapp:true}));
  const sql=await readFile(new URL("../../sql/findi/047-pending-privacy.sql",import.meta.url),"utf8");
  await query("UPDATE findi.stores SET auto_private=auto_private || $2::jsonb WHERE id=$1",
    [storeId,{pendingIdentity:{publishLocation:false,whatsapp:true}}]);
  await db.exec(sql);
  const store=(await service.inventory(actors.buyer)).store;
  assert.deepEqual(store.private.location,business().location);
  assert.equal(store.profile.location,null);
  assert.equal(store.profile.address,"");
  assert.equal(store.profile.whatsapp,true);
  await query("UPDATE findi.stores SET auto_private=auto_private || $2::jsonb WHERE id=$1",
    [storeId,{pendingIdentity:{publishLocation:true,whatsapp:false}}]);
  await db.exec(sql);
  const after=(await service.inventory(actors.buyer)).store;
  assert.equal(after.profile.whatsapp,false);
  assert.equal(after.profile.location,null);
});

async function reviewIndex(call,shop){
 assert.equal(shop.active,false);
 await assert.rejects(call({action:'storeVisibility',id:shop.id,active:true}));
 await call({action:'storeRights',id:shop.id,photos:false,authorization:'authorized',termsUrl:shop.origin+'/terms',reviewConfirmed:true,note:'fixture'});
 await call({action:'storeVisibility',id:shop.id,active:true});
}

test("external catalog: import, search, update and pause",async t=>{
 const {external,extractProduct}=await import('../lib/automotive/external.js');
 const {service,actors}=await fixture(t);
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 await assert.rejects(external(service,actors.vendor,{action:'list'}));
 const store=await call({action:'store',name:'Local',origin:'https://local.test',active:true});
 await reviewIndex(call,store);
 const data=extractProduct('<script type="application/ld+json">{"@type":"Product","name":"Farol","offers":{"priceCurrency":"CLP","price":3000}}</script>');
 assert.equal(data.price,3000);
 const row={...data,url:'https://local.test/1',make:'Toyota',year:2015};
 const save=rows=>call({action:'import',storeId:store.id,rows});
 await assert.rejects(save([row,{...row,url:'https://other.test/2'}]));
 assert.equal((await service.catalog({source:'external'})).items.length,0);
 await save([row,{...row,url:'https://local.test/2',price:5000}]);
 assert.equal((await service.catalog({category:'Iluminación',maxPrice:4000})).total,1);
 assert.equal((await service.catalog({category:'Frenos'})).total,0);
 await assert.rejects(service.catalog({category:'unknown'}));
 const result=await service.catalog({q:'foco',year:2015,maxPrice:4000});
 assert.equal(result.items.length,1);
 const key=result.items[0].id;
 assert.equal((await service.part(key)).externalUrl,row.url);
 await save([{...row,price:8000}]);
 assert.deepEqual((await service.catalog({sort:'price'})).items.map(x=>x.price),[5000,8000]);
 assert.equal((await service.catalog({source:'trovio'})).items.length,0);
 const hide={action:'storeVisibility',id:store.id,active:false};
 await assert.rejects(external(service,actors.vendor,hide));
 await assert.rejects(call({...hide,active:'false'}));
 await call(hide);
 await assert.rejects(call({action:'store',...store,active:true}));
 await assert.rejects(service.part(key));
 assert.equal((await service.catalog()).items.length,0);
 const [hidden]=await call({action:'list'});
 assert.equal(hidden.active,false);
 assert.equal(hidden.eligible,2);
 await call({action:'visibility',id:key,active:false});
 await call({...hide,active:true});
 assert.equal((await service.catalog()).total,1);
 await assert.rejects(service.part(key));
 assert.equal((await call({action:'list'}))[0].total,2);
});

test('external gallery keeps original order and ignores placeholders, logos and related products',async()=>{
 const {extractProduct}=await import('../lib/automotive/external.js');
 const page=new URL('https://shop.test/p/1');
 const item=extractProduct(`<script type="application/ld+json">{"@type":"Product","image":[{"url":"/a.jpg"},"/b.png","http://shop.test/c.jpg"]}</script>
 <div class="woocommerce-product-gallery__image"><a href="/a.jpg"></a><a href="/c.webp"></a></div>`,page);
 assert.deepEqual(item.images,['https://shop.test/a.jpg','https://shop.test/b.png','https://shop.test/c.webp']);
 assert.deepEqual(extractProduct('<meta property="og:image" content="/logo.png"><div class="pgal-main"><img src="/placeholder.svg"></div><img src="/other.png">',page).images,[]);
 assert.deepEqual(extractProduct('<meta property="og:image" content="/product.jpg">',page).images,['https://shop.test/product.jpg']);
});

test("catalog sync is opt-in, limits work and rejects unrelated sitemap URLs",async t=>{
 const {syncCatalog,sitemapLinks,issue}=await import('../lib/automotive/catalog-sync.js');
 const {service,actors}=await fixture(t);
 const {external}=await import('../lib/automotive/external.js');
 const origin='https://shop.test';
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 const s=await call({action:'store',origin,name:'Test',active:true});
 await reviewIndex(call,s);
 assert.equal(await syncCatalog(service),undefined);
 assert.deepEqual(sitemapLinks('<urlset><url><loc>https://shop.test/producto/b</loc></url><url><loc>https://other.test/producto/a</loc></url></urlset>',origin).products,[origin+'/producto/b']);
 assert.ok(issue({price:1000},{name:'Filtro',price:2000}));
 await assert.rejects(call({action:'sync',enabled:true,id:s.id}));
 await service.pool.query('UPDATE findi.external_stores SET sync_enabled=true');
 assert.equal((await syncCatalog(service)).checked,0);
 await service.pool.query('UPDATE findi.external_stores SET sitemap=$1',[origin+'/sitemap.xml']);
 await call({action:'import',storeId:s.id,rows:[{url:origin+'/producto/a',name:'Filtro',price:1000}]});
 const report=await syncCatalog(service,async u=>({data:Buffer.from(u.pathname.endsWith('.xml')?'<urlset><url><loc>https://shop.test/producto/b</loc></url></urlset>':'<script type="application/ld+json">{"@type":"Product","name":"Filtro","offers":{"priceCurrency":"CLP","price":1100}}</script>')}));
 assert.equal(report.maps,1);
 assert.equal(report.checked,2);
 assert.equal(report.changed,1);
 assert.equal((await service.one('SELECT price FROM findi.external_parts WHERE url=$1',[origin+'/producto/a'])).price,1100);
 const runs=await call({action:'runs'});
 assert.equal(runs.length,2);
 await service.pool.query('UPDATE findi.catalog_runs SET duration_ms=1100000');
 assert.equal(await syncCatalog(service),undefined);
});

test("URL-only batches, store SKU, normalized tracking and indexed search", async t=>{
 const {external}=await import('../lib/automotive/external.js');
 const {service,actors}=await fixture(t);
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 const origin='https://example.test';
 const store=await call({action:'store',name:'Local',origin,active:true});
 await reviewIndex(call,store);

 const save=rows=>call({action:'import',storeId:store.id,rows});
 const row={url:origin+'/part',name:'Óptico',sku:'K-240',imageUrl:origin+'/a.jpg',price:8900};
 const publish={action:'publish',storeId:store.id,rows:[row]};
 await assert.rejects(external(service,actors.vendor,publish));
 await assert.rejects(call({...publish,rows:[{...row,price:0}]}));
 const {ids}=await call(publish);
 await assert.rejects(call({...publish,rows:[{...row,price:1,url:row.url+'?utm_source=qa'}]}));
 assert.equal((await service.one('SELECT price FROM findi.external_parts WHERE id=$1',ids)).price,8900);
 assert.deepEqual((await save([{...row,url:row.url+'?utm_source=qa#abc'}])).ids,ids);
 assert.equal((await service.part(ids[0])).media[0].url,'/assets/referencias/optico.webp');
 assert.equal((await service.one('SELECT count(*)::int n FROM findi.external_photos')).n,0);
 await assert.rejects(save([{...row,sku:'k-240',url:origin+'/different'}]));
 assert.deepEqual((await save([{...row,imageUrl:'https://other.test/a.jpg'}])).ids,ids);
 for(let i=0;i<5;i++) {
  const rows=Array.from({length:1000},(_,j)=>({...row,url:origin+'/p/'+(i*1000+j),sku:'ref'+(i*1000+j)}));
  const first=await save(rows);
  assert.equal(first.written,1000);
  if(!i){
   await assert.rejects(save([...rows,rows[0]]));
   rows[1].price=9000;
   const next=await save(rows);
   assert.equal(next.written,1);
   assert.equal(next.unchanged,999);
   assert.deepEqual(next.ids,first.ids);
  }
 }
 for(const sort of ['','price','price_desc']){
   const q={source:'external',pageSize:'48',sort};
   const first=await service.catalog(q);
   assert.equal(first.items.length,48);
   assert.equal(first.total,5001);
   assert.equal(first.totalPages,105);
   const last=await service.catalog({...q,page:105,rotation:first.rotation});
   assert.equal(last.items.length,9);
   assert.equal(last.hasMore,false);
   assert.equal(new Set([...first.items,...last.items].map(x=>x.id)).size,57);
 }
 assert.equal((await service.catalog({q:'optico ref4999',source:'external'})).items.length,1);
 assert.equal((await service.catalog({q:'%',source:'external'})).items.length,0);
});

test('catalog filters combine multiple models, year ranges, store locations and price', async t=>{
 const {external}=await import('../lib/automotive/external.js');
 const {service,actors}=await fixture(t);
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 const store=await call({action:'store',name:'Local',origin:'https://local.test',active:true,locations:[{commune:'Quinta Normal',city:'Santiago'},{commune:'Rancagua',city:'Rancagua'}]});
 await reviewIndex(call,store);
 const row={name:'Filtro 2014–2022',url:'https://local.test/1',price:12000,make:'Toyota',model:'Corolla, Yaris'};
 const save=r=>call({action:'import',storeId:store.id,rows:[r]});
 await save(row);
 await save({...row,url:'https://local.test/2',years:'2016,2020',condition:'nuevo'});
 const q={make:'Toyota',model:'Yaris',year:'2018',minPrice:'12000',maxPrice:'12000',source:'external',condition:'sin_informar',region:'Metropolitana de Santiago',city:'Santiago',commune:'Quinta Normal'};
 for(const sort of ['','price','recent'])assert.equal((await service.catalog({...q,sort})).total,1);
 for(const exclude of [{year:2023},{model:'Yari'},{city:'Rancagua'},{condition:'nuevo'}])assert.equal((await service.catalog({...q,...exclude})).total,0);
 assert.equal((await service.catalog({...q,year:2020,condition:''})).total,2);
 await assert.rejects(save({...row,years:'2023-2014'}));
 await service.pool.query("UPDATE findi.external_parts SET vehicle_make='Toyota, Ford',vehicle_model='Yaris, Escape',details=details || $1::jsonb WHERE url=$2",[JSON.stringify({modelsByMake:{toyota:'Yaris',ford:'Escape'}}),row.url]);
 assert.equal((await service.catalog({...q,model:'Escape'})).total,0);
 assert.equal((await service.catalog({...q,model:'Escape',make:'Ford'})).total,1);
});

test('store rights suppress images and exclusions survive future imports and domain aliases',async t=>{
 const {external}=await import('../lib/automotive/external.js');
 const {service,actors}=await fixture(t);
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 const create={action:'store',origin:'https://www.shop.test',name:'Test',active:true};
 const shop=await call(create);
 const rights={action:'storeRights',id:shop.id,termsUrl:shop.origin+'/terms',reviewConfirmed:true,authorization:'authorized',photos:false};
 await assert.rejects(call(rights));
 await assert.rejects(external(service,actors.vendor,{...rights,note:'x'}));
 await reviewIndex(call,shop);
 const batch={action:'import',storeId:shop.id,rows:[{url:create.origin+'/one',name:'A',imageUrl:create.origin+'/one.jpg'}]};
 const {ids}=await call(batch);
 await assert.rejects(call({...rights,note:'fixture',photos:true}));
 await service.one("UPDATE findi.external_parts SET details=details || '{\"description\":\"legacy\",\"imageUrls\":[\"https://shop.test/a.jpg\"]}'::jsonb WHERE id=$1",ids);
 assert.equal((await service.part(ids[0])).details.description,undefined);
 await service.pool.query('UPDATE findi.external_stores SET next_read_at=null');
 await call({...rights,note:'fixture',photos:false});
 assert.deepEqual((await service.part(ids[0])).media,[]);
 assert.deepEqual((await service.catalog({source:'external'})).items[0].media,[]);
 await call({...rights,authorization:'rejected'});
 await assert.rejects(call(batch));
 await assert.rejects(service.part(ids[0]));
 await assert.rejects(call({action:'storeVisibility',id:shop.id,active:true}));
 const exclude={action:'excludeStore',id:shop.id,domain:'shop.test',reason:'fixture'};
 await assert.rejects(call({...exclude,domain:'other.test'}));
 await call(exclude);
 for(const action of [batch,{...rights,note:'test'},{...create,origin:'https://shop.test'},{...create,origin:'https://new.shop.test'},{action:'sync',enabled:true,id:shop.id},{action:'storeVisibility',id:shop.id,active:true}])await assert.rejects(call(action));
 assert.ok((await call({action:'list'}))[0].excluded_at);
});

test('index policy protects prices, reviews and restricted routes',async t=>{
 const {external}=await import('../lib/automotive/external.js');
 const {service,actors}=await fixture(t);
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 const origin='https://shop.test';
 const shop=await call({action:'store',origin,name:'Test',active:false});
 const save=(path,price)=>call({action:'import',storeId:shop.id,rows:[{url:origin+path,price,name:'Oferta:  Radiador   Toyota | envío gratis'}]});
 await assert.rejects(save('/public',100));
 await reviewIndex(call,shop);
 assert.equal((await call({action:'list'}))[0].reviews.length,1);
 await assert.rejects(save('/private/1',100));
 const {ids:[id]}=await save('/public',100);
 await save('/public',200);
 assert.equal((await service.one("SELECT to_regclass('findi.catalog_prices') AS rel")).rel,null);
 assert.equal((await service.part(id)).price,200);
 const retry=await save('/public',200);
 assert.equal(retry.written,0);
 assert.deepEqual(retry.ids,[id]);
 await assert.rejects(call({action:'history',id}));
 const age=days=>service.pool.query("UPDATE findi.external_parts SET updated_at=now()-$1*interval '1 day' WHERE id=$2",[days,id]);
 assert.equal((await service.part(id)).name,'Radiador Toyota');
 await age(8);
 assert.equal((await service.part(id)).priceStatus,'aging');
 await age(16);
 assert.equal((await service.part(id)).price,null);
 assert.equal((await service.catalog({source:'external',minPrice:'10'})).total,0);
 await age(31);
 await assert.rejects(service.part(id));
 assert.equal((await service.catalog({source:'external'})).total,0);
 assert.equal((await save('/public',200)).written,1);
 assert.equal((await service.part(id)).price,200);
 await save('/public',300);
 assert.equal((await service.part(id)).price,300);
});

test('external URL resolves domains, pending shops, duplicates, restrictions and product fields',async t=>{
 const {external,extractProduct}=await import('../lib/automotive/external.js');
 const {fillProduct}=await import('../lib/automotive/product-fields.js');
 const {service,actors}=await fixture(t);
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nDisallow: /private');
 const resolve=url=>call({action:'resolveUrl',url});
 const origin='https://www.example.cl';
 await assert.rejects(resolve(origin));
 const result=await resolve(origin+'/p?utm_source=test');
 assert.equal(result.created,true);
 const [shop]=await call({action:'list'});
 assert.equal(shop.active,false);
 assert.equal(shop.rights_status,'pending');
 await assert.rejects(call({action:'preview',url:result.url,storeId:shop.id}));
 const item=extractProduct('<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'Filtro de aire Toyota Yaris 2014-2019',sku:'01',brand:{name:'ACME'},offers:{priceCurrency:'CLP',price:3450,availability:'https://schema.org/InStock'}})+'</script><table><tr><td>Código OEM</td><td>AB345</td></tr></table>');
 const filled=fillProduct(item,[{make:'Toyota',model:'Yaris'}]);
 assert.deepEqual([filled.make,filled.model,filled.years,filled.partBrand,filled.partNumber,filled.sku,filled.stock,filled.price],['Toyota','Yaris','2014–2019','ACME','AB345','01','InStock',3450]);
 assert.match(filled.referenceUrl,/aire.webp$/);
 assert.equal(extractProduct('<h1>Bombín</h1><span class="sku">123</span>').partNumber,'');
 await reviewIndex(call,shop);
 const {ids}=await call({action:'import',storeId:shop.id,rows:[{...filled,url:result.url}]});
 const repeat=await resolve('https://example.cl/p');
 assert.equal(repeat.created,false);
 assert.equal(repeat.existing.id,ids[0]);
 const update={action:'updateProduct',id:ids[0],storeId:shop.id,rows:[{...filled,url:result.url,price:5000}]};
 await assert.rejects(call({...update,action:'createProduct'}));
 await assert.rejects(call({...update,rows:[{...filled,url:origin+'/different'}]}));
 await call(update);
 assert.equal((await service.part(ids[0])).price,5000);
 await call({action:'visibility',id:ids[0],active:false});
 await assert.rejects(service.part(ids[0]));
 await call({action:'visibility',id:ids[0],active:true});
 assert.equal((await service.part(ids[0])).price,5000);
 assert.equal((await call({action:'inventory',search:'AB345'})).length,1);
 await call({action:'excludeStore',id:shop.id,domain:'example.cl',reason:'fixture'});
 await assert.rejects(resolve('https://sub.example.cl/p'));
});

test('admin indexed pages isolate stores and review only the saved URL without publishing',async t=>{
 const {external}=await import('../lib/automotive/external.js');
 const {service,actors}=await fixture(t);
 const origin='https://shop.test';
 let price=12345;
 const call=b=>external(service,actors.admin,b,async()=> 'User-agent: *\nAllow: /',async u=>{
   assert.equal(u.href,origin+'/one');
   return {data:Buffer.from(`<script type="application/ld+json">{"@type":"Product","name":"Filtro","offers":{"price":${price},"priceCurrency":"CLP","availability":"https://schema.org/OutOfStock"}}</script>`)};
 });
 const shop=await call({action:'store',origin,name:'Test',active:false});
 await reviewIndex(call,shop);
 const {ids:[id,other]}=await call({action:'import',storeId:shop.id,rows:['one','two'].map(path=>({url:origin+'/'+path,price:200,name:'Filtro '+path}))});
 await call({action:'storeVisibility',id:shop.id,active:false});
 assert.equal((await call({action:'storePage',picker:true})).shops[0].total,2);
 assert.equal((await call({action:'storePage'})).visible,0);
 const page=await call({action:'inventoryPage',storeId:shop.id,size:1,offset:1});
 assert.equal(page.total,2);
 assert.equal(page.rows.length,1);
 assert.equal((await call({action:'inventoryPage',search:'one'})).rows[0].id,id);
 await service.pool.query('UPDATE findi.external_stores SET next_read_at=null WHERE id=$1',[shop.id]);
 const row=await call({action:'reviewProduct',id,url:origin+'/two'});
 assert.equal(Number(row.price),price);
 assert.equal(row.sold_out,true);
 assert.ok(row.checked_at);
 assert.equal(Number((await service.one('SELECT price FROM findi.external_parts WHERE id=$1',[other])).price),200);
 await service.pool.query('UPDATE findi.external_stores SET next_read_at=null WHERE id=$1',[shop.id]);
 price=0;
 await assert.rejects(call({action:'reviewProduct',id}),/precio/);
 assert.equal(Number((await service.one('SELECT price FROM findi.external_parts WHERE id=$1',[id])).price),12345);
 assert.equal((await call({action:'list'}))[0].active,false);
});

test('manual advertising requires confirmation, reserves house space and expires in Chile',async t=>{
 const {adAdmin,adFeed,countAds}=await import('../lib/automotive/ads.js');
 const {service,actors}=await fixture(t);
 const previous=process.env.R2_PUBLIC_BASE_URL;
 process.env.R2_PUBLIC_BASE_URL='https://media.test';
 t.after(()=>{if(previous===undefined)delete process.env.R2_PUBLIC_BASE_URL;else process.env.R2_PUBLIC_BASE_URL=previous;});
 const admin=b=>adAdmin(service,actors.admin,b);
 const banner=k=>'https://media.test/ads/'+k+'/'+randomUUID()+'/detalle.webp';
 const data={action:'save',name:'Promotion',company:'Shop',mobile:banner('mobile'),desktop:banner('desktop'),enabled:true,
 start:'2025-01-01',finish:'2099-01-01',weight:1,payment:'transfer',amount:35000,target:'whatsapp',phone:'+56 9 1234 5678',contact:'private',notes:'not public'};
 await assert.rejects(adAdmin(service,actors.vendor,data));
 await assert.rejects(admin(data),/Confirma/);
 await assert.rejects(admin({...data,payment:'pending'}));
 await assert.rejects(admin({...data,confirm:true,target:'web',url:'javascript:alert(0)'}));
 assert.equal((await adFeed(service,{})).slides.length,3);
 const saved=await admin({...data,confirm:true});
 const ad=(await adFeed(service,{})).slides.find(v=>v.id===saved.id);
 assert.ok(ad.href.startsWith('https://wa.me/56912345678'));
 assert.ok(!JSON.stringify(ad).includes('private'));
 await countAds(service,{consent:'visits-v1',rows:[{id:ad.id,view:true,click:true},{id:'house-ads',view:true}]});
 const list=await admin({action:'list'});
 assert.equal(list.rows[0].whatsapp,1);
 assert.equal(list.own[0].views,1);
 assert.equal(Number(list.stats.revenue),35000);
 await admin({...data,id:ad.id,version:1,enabled:false});
 assert.equal((await adFeed(service,{})).slides.length,3);
 await assert.rejects(admin({...data,id:ad.id,version:1}));
 await admin({...data,payment:'courtesy',finish:'2025-01-02'});
 assert.equal((await admin({action:'list'})).stats.live,0);
 for(let i=0;i<6;i++)await admin({...data,payment:'courtesy'});
 const feed=await adFeed(service,{});
 assert.equal(feed.slides.length,5);
 assert.equal(feed.slides.filter(v=>v.id.startsWith('house-')).length,1);
 await admin({...list.settings,action:'settings',commercial:false});
 assert.equal((await adFeed(service,{})).slides.length,3);
});

test('seller advertising isolates private previews and payment, renews with permanent benefit',async t=>{
 const {sellerAds,adAdmin,adFeed}=await import('../lib/automotive/ads.js');
 const {service,actors}=await fixture(t);
 const seller=b=>sellerAds(service,actors.vendor,b);
 const admin=b=>adAdmin(service,actors.admin,b);
 const {default:sharp}=await import('sharp');
 const image=async ratio=>(await sharp({create:{width:ratio*100,height:100,channels:3,background:'white'}}).webp().toBuffer()).toString('base64');
 const initial=await seller({action:'list'});
 assert.equal(initial.rows.length,0);
 assert.equal(initial.tariff.amount,19990);
 const data={name:'Taller',target:'profile',action:'submit',payment:'transfer',enabled:true,amount:1,store_id:'store2',mobileFile:await image(3),desktopFile:await image(6)};
 const {id}=await seller(data);
 const list=await seller({action:'list'});
 assert.equal(list.rows[0].data.payment,'pending');
 assert.equal(list.rows[0].data.amount,19990);
 assert.equal(list.rows[0].status,'Pendiente de transferencia');
 assert.equal(list.rows[0].preview,true);
 assert.equal(list.rows[0].data.notes,undefined);
 assert.ok((await seller({id,action:'images'})).mobile.startsWith('data:image/webp'));
 for(const action of ['images','discard','draft'])await assert.rejects(sellerAds(service,actors.other,{action,id,version:1}));
 assert.equal((await adFeed(service,{})).slides.length,3);
 const r=(await admin({action:'list',status:'Pendiente de transferencia'})).rows[0];
 const confirm={...r.data,id,action:'save',version:1,payment:'transfer',confirm:true,start:r.start,finish:r.finish,enabled:false};
 await admin(confirm);
 assert.equal((await seller({action:'list'})).rows[0].status,'En revisión');
 await assert.rejects(seller({action:'discard',id,version:2}));
 await assert.rejects(admin(confirm));
 await admin({...confirm,version:2,reason:'Corregir logo'});
 assert.equal((await seller({action:'list'})).rows[0].reason,'Corregir logo');
 await seller({...data,id,version:3});
 assert.equal((await adFeed(service,{})).slides.length,3);
 const cfg=(await admin({action:'list'})).settings;
 await admin({...cfg,action:'settings',price:59980});
 assert.equal((await seller({action:'list'})).rows[0].data.amount,19990);
 const renewal=await seller({action:'submit',renew:id,version:4,target:'profile',name:'Renovar'});
 assert.equal(renewal.amount,29990);
 await seller({name:'A',action:'draft'});
 await seller({name:'B',action:'draft'});
 await assert.rejects(seller({name:'C',action:'draft'}),/tres anuncios/);
 await seller({action:'discard',id:renewal.id,version:1});
 assert.equal((await seller({action:'list'})).pending,2);
 const {S3Client}=await import('@aws-sdk/client-s3');
 const writes=t.mock.method(S3Client.prototype,'send',async()=>({}));
 for(const [key,value] of Object.entries({IMAGE_STORAGE_PROVIDER:'r2',R2_ACCOUNT_ID:'a'.repeat(32),R2_BUCKET:'bucket',R2_PUBLIC_BASE_URL:'https://media.test',FINDI_R2_ACCESS_KEY_ID:'fixture',FINDI_R2_SECRET_ACCESS_KEY:'fixture'})){
   const prev=process.env[key];process.env[key]=value;
   t.after(()=>{if(prev===undefined)delete process.env[key];else process.env[key]=prev;});
 }
 await admin({...confirm,version:4,enabled:true});
 assert.equal(writes.mock.callCount(),2);
 const sql=t.mock.method(service.pool,'query');
 const published=await adFeed(service,{});
 assert.equal(sql.mock.callCount(),1);
 assert.ok(published.slides.some(x=>x.id===id&&x.mobile.startsWith('https://media.test/ads/mobile/')));
 assert.equal((await seller({action:'list'})).rows[0].preview,false);
 await seller({id,version:5,action:'submit',name:'Edición',target:'profile'});
 assert.ok(!(await adFeed(service,{})).slides.some(x=>x.id===id));
 assert.equal(writes.mock.callCount(),2);
});
