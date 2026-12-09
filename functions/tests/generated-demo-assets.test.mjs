import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GENERATED_DEMO_PARTS } from "../scripts/lib/generated-demo-inventory.mjs";
import { prepareProductImage } from "../lib/services/image-storage.service.js";
import { KUV100_DEMO_PARTS } from "../scripts/lib/kuv100-demo-inventory.mjs";

test("KUV100 scenario has three donor-car photos and eight distinct new or used piece photos with valid hashes", async () => {
  const directory = new URL("../scripts/assets/kuv100-demo/", import.meta.url);
  const manifest = JSON.parse(
    await readFile(new URL("manifest.json", directory), "utf8"),
  );
  assert.equal(manifest.generator, "built-in image_gen");
  assert.equal(manifest.synthetic, true);
  assert.equal(manifest.images.length, 11);
  assert.equal(manifest.images.filter((p) => p.kind === "donor-car").length, 3);
  const hashes = new Set();
  for (const record of manifest.images) {
    const bytes = await readFile(new URL(record.file, directory));
    const hash = createHash("sha256").update(bytes).digest("hex");
    assert.equal(hash, record.sha256);
    assert.ok(!hashes.has(hash));
    hashes.add(hash);
    assert.ok(record.prompt.includes("Subject:"));
    const prepared = await prepareProductImage(bytes, "image/webp");
    assert.ok(prepared.width <= 1280 && prepared.height <= 1280);
    assert.ok(prepared.thumbnail.length < prepared.main.length);
  }
  for (const part of KUV100_DEMO_PARTS) {
    const photo = manifest.images.find((p) => p.file === part.file);
    assert.ok(photo, part.key + " needs a recorded asset");
    assert.equal(photo.kind, part.imageKind);
    if (part.condition === "en_desarme") assert.equal(photo.kind, "donor-car");
    if (part.condition === "nuevo") assert.ok(part.file.includes("-new."));
  }
});

test("generated demo catalog has twelve distinct, valid photographs with recorded prompts and hashes", async () => {
  const directory = new URL(
    "../scripts/assets/demo-expansion/",
    import.meta.url,
  );
  const manifest = JSON.parse(
    await readFile(new URL("manifest.json", directory), "utf8"),
  );
  assert.equal(manifest.generator, "built-in image_gen");
  assert.equal(manifest.synthetic, true);
  assert.equal(manifest.images.length, GENERATED_DEMO_PARTS.length);
  const hashes = new Set();
  for (const item of GENERATED_DEMO_PARTS) {
    const bytes = await readFile(new URL(item.file, directory));
    const record = manifest.images.find((image) => image.file === item.file);
    const hash = createHash("sha256").update(bytes).digest("hex");
    assert.equal(hash, record.sha256);
    assert.ok(record.prompt.includes("DEMO · IMAGEN GENERADA"));
    assert.ok(
      !hashes.has(hash),
      "Each product needs its own distinct photograph",
    );
    hashes.add(hash);
    const processed = await prepareProductImage(bytes, "image/webp");
    assert.ok(processed.width <= 1280 && processed.height <= 1280);
    assert.ok(processed.thumbnail.length < processed.main.length);
  }
});
