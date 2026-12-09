import pg from "pg";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { cloudAuth, secretValue, projectId } from "./lib/sql-cloud.mjs";
import { preserveServerConfig } from "./lib/server-config.mjs";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
import { AutoService } from "../lib/automotive/service.js";
import { AutoMedia } from "../lib/automotive/media.js";
import {
  imageStorageConfig,
  prepareProductImage,
} from "../lib/services/image-storage.service.js";
import { MOBILE_DEMO_ACCOUNTS } from "./lib/mobile-demo-inventory.mjs";
import {
  GENERATED_DEMO_PARTS,
  seedGeneratedDemoInventory,
} from "./lib/generated-demo-inventory.mjs";
import { COMPARISON_DEMO_PARTS } from "./lib/comparison-demo-inventory.mjs";
import { KUV100_DEMO_PARTS } from "./lib/kuv100-demo-inventory.mjs";

async function main() {
  if (
    !process.argv.includes("--production-demo") ||
    process.env.CONFIRM_PROJECT_ID !== "cotizapp-d71c8" ||
    projectId !== "cotizapp-d71c8"
  )
    throw new Error("DEMO_EXPLICIT_PRODUCTION_AUTHORIZATION_REQUIRED");
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw new Error("DEMO_REAL_AUTH_REQUIRED");
  const apply = process.argv.includes("--apply"),
    auth = await cloudAuth();
  if (
    process.argv.includes("--comparison") &&
    process.argv.includes("--kuv100")
  )
    throw new Error("DEMO_SELECT_ONE_SCENARIO");
  const parts = process.argv.includes("--kuv100")
    ? KUV100_DEMO_PARTS
    : process.argv.includes("--comparison")
      ? COMPARISON_DEMO_PARTS
      : GENERATED_DEMO_PARTS;
  const deployed = (
    await auth.request({
      url: `https://cloudfunctions.googleapis.com/v2/projects/${projectId}/locations/southamerica-west1/functions/api`,
    })
  ).data.serviceConfig;
  const config = preserveServerConfig(
    deployed.environmentVariables || {},
    projectId,
  );
  if (config.SQL_PROVIDER !== "neon" || config.USE_SQL_DATABASE !== "true")
    throw new Error("DEMO_PRODUCTION_NEON_REQUIRED");
  // Use the deployed storage configuration; never load or overwrite local connection values.
  for (const key of [
    "IMAGE_STORAGE_PROVIDER",
    "R2_ACCOUNT_ID",
    "R2_BUCKET",
    "R2_PUBLIC_BASE_URL",
  ])
    process.env[key] = config[key] || "";
  if (!imageStorageConfig().configured)
    throw new Error("DEMO_DEPLOYED_STORAGE_REQUIRED");
  const images = new Map();
  const directory =
    parts === KUV100_DEMO_PARTS ? "kuv100-demo" : "demo-expansion";
  const manifest = JSON.parse(
    await readFile(
      new URL(`./assets/${directory}/manifest.json`, import.meta.url),
      "utf8",
    ),
  );
  for (const item of parts) {
    const bytes = await readFile(
      new URL(`./assets/${directory}/${item.file}`, import.meta.url),
    );
    if (
      manifest.images.find((image) => image.file === item.file)?.sha256 !==
      createHash("sha256").update(bytes).digest("hex")
    )
      throw new Error("DEMO_IMAGE_HASH_MISMATCH");
    await prepareProductImage(bytes, "image/webp");
    images.set(item.key, bytes);
  }
  const accounts = ["vendor", "other"].map((key) => [
    key,
    MOBILE_DEMO_ACCOUNTS[key],
  ]);
  const identities =
    (
      await auth.request({
        url: `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`,
        method: "POST",
        data: { localId: accounts.map(([, account]) => account.uid) },
      })
    ).data.users || [];
  const pool = new pg.Pool({
    ...neonPoolOptions(await secretValue(auth, "DATABASE_URL")),
    max: 4,
    connectionTimeoutMillis: 15000,
  });
  try {
    const service = new AutoService(pool),
      actors = {};
    for (const [key, expected] of accounts) {
      const user = identities.find((u) => u.localId === expected.uid);
      const profile = await service.one(
        "SELECT * FROM findi.users WHERE id=$1",
        [expected.uid],
      );
      if (
        !user ||
        user.email !== expected.email ||
        !user.emailVerified ||
        user.disabled ||
        JSON.parse(user.customAttributes || "{}").demo !== true ||
        profile?.email !== expected.email
      )
        throw new Error("DEMO_EXISTING_FLAGGED_IDENTITY_REQUIRED");
      actors[key] = {
        uid: expected.uid,
        email: expected.email,
        verified: true,
        admin: false,
        profile,
      };
    }
    if (apply) {
      // Read credentials only for the explicit mutation. No identity changes are made.
      for (const key of [
        "FINDI_R2_ACCESS_KEY_ID",
        "FINDI_R2_SECRET_ACCESS_KEY",
      ])
        process.env[key] = await secretValue(auth, key);
    }
    const media = new AutoMedia(service);
    const result = await seedGeneratedDemoInventory(
      service,
      actors,
      (actor, item) =>
        media.upload(
          actor,
          "pieza",
          item.id,
          item.mediaId,
          images.get(item.key),
          "image/webp",
        ),
      { apply, parts },
    );
    // Re-read persisted inventory and media, then fetch both public image variants.
    if (apply) {
      const checked = await seedGeneratedDemoInventory(
        service,
        actors,
        undefined,
        { parts },
      );
      if (checked.pendingPieces || checked.pendingPhotos)
        throw new Error("DEMO_PERSISTENCE_VERIFICATION_FAILED");
      const { generatedDemoId } =
        await import("./lib/generated-demo-inventory.mjs");
      const origin = new URL(config.R2_PUBLIC_BASE_URL).origin;
      const inventories = {};
      for (const owner of ["vendor", "other"])
        inventories[owner] = await service.inventory(actors[owner]);
      for (const item of parts) {
        const saved = inventories[item.owner].parts.find(
          (p) => p.id === generatedDemoId(item.key),
        );
        if (!saved || inventories[item.owner].store.demo !== true)
          throw new Error("DEMO_INVENTORY_VERIFICATION_FAILED");
        const photo = saved.media.find(
          (m) => m.id === generatedDemoId(`photo:${item.key}`),
        );
        if (
          saved.store_id !== result.stores[item.owner === "vendor" ? 0 : 1] ||
          !photo
        )
          throw new Error("DEMO_PUBLIC_INVENTORY_VERIFICATION_FAILED");
        if ((item.state || "publicado") === "publicado") {
          const published = await service.part(saved.id);
          if (
            !published.store.demo ||
            published.availability !== (item.availability || "disponible")
          )
            throw new Error("DEMO_PUBLIC_INVENTORY_VERIFICATION_FAILED");
        }
        for (const url of [photo.url, photo.thumbnail_url]) {
          if (new URL(url).origin !== origin)
            throw new Error("DEMO_IMAGE_ORIGIN_MISMATCH");
          const response = await fetch(url, {
            method: "HEAD",
            signal: AbortSignal.timeout(30000),
          });
          if (
            !response.ok ||
            !response.headers.get("content-type")?.startsWith("image/")
          )
            throw new Error("DEMO_PUBLIC_IMAGE_VERIFICATION_FAILED");
        }
      }
    }
    console.log(
      JSON.stringify({
        ...result,
        identitiesChanged: false,
        existingInventoryPreserved: true,
        publicImagesVerified: apply,
      }),
    );
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(
    "Demo expansion failed:",
    /^DEMO_[A-Z_]+$/.test(e.message || "")
      ? e.message
      : e.code || e.response?.status || "DEMO_EXPANSION_FAILED",
  );
  process.exitCode = 1;
});
