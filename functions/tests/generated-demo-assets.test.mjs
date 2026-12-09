import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { GENERATED_DEMO_PARTS } from "../scripts/lib/generated-demo-inventory.mjs";
import { prepareProductImage } from "../lib/services/image-storage.service.js";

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
