import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  symlinkSync,
  lstatSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import assert from "node:assert/strict";
const dir = process.argv[2];
const files = [
  "angular.json",
  "package.json",
  "tsconfig.json",
  "tsconfig.app.json",
  "server.ts",
  "functions/package.json",
  "functions/tsconfig.json",
  "functions/scripts/lib/schema-migrations.mjs",
  "e2e/recurring-local.mjs",
];
for (const root of ["src", "functions/src", "sql/findi"]) {
  for (const entry of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    assert(!entry.isSymbolicLink());
    if (
      !entry.isFile() ||
      entry.name.startsWith(".") ||
      entry.name.endsWith(".spec.ts")
    )
      continue;
    const path = entry.parentPath + "/" + entry.name;
    if (
      root === "sql/findi"
        ? !/^sql\/findi\/\d{3}-[\w-]+\.sql$/.test(path)
        : !/\.(ts|scss|html|css|woff2|svg|ico|png|webp|jpg|txt|json)$/.test(
            path,
          )
    )
      continue;
    files.push(path);
  }
}
const hash = createHash("sha256");
let substitutions = 0;
const hashes = new Map();
for (const path of files.sort()) {
  assert(lstatSync(path).isFile());
  let data = readFileSync(path);
  const digest = createHash("sha256").update(data).digest("hex");
  hashes.set(path, digest);
  hash.update(path + " " + digest + "\n");
  if (path === "src/app/core/config/firebase.config.ts") {
    const original = data.toString();
    data = Buffer.from(
      original.replace(
        /const DEFAULT_FIREBASE_CONFIG: FirebaseOptions = \{[^{}]+\};/g,
        (match) => {
          assert(match.includes("cotizapp-d71c8.firebaseapp.com"));
          substitutions++;
          return "const DEFAULT_FIREBASE_CONFIG: FirebaseOptions = {apiKey:'local-only',projectId:'demo-e2e-isolated',authDomain:'localhost'};";
        },
      ),
    );
    assert(!data.includes("cotizapp-d71c8"));
  }
  if (/\.(ts|json|html|mjs)$/.test(path))
    assert(
      !/AIza[\w-]{35}|BEGIN [^\n]*PRIVATE KEY|postgres(?:ql)?:\/\/[^\s]+:[^\s]+@/.test(
        data.toString(),
      ),
      path,
    );
  mkdirSync(dirname(dir + "/" + path), { recursive: true });
  writeFileSync(dir + "/" + path, data);
}
assert.equal(substitutions, 1);
for (const [path, digest] of hashes)
  assert.equal(
    createHash("sha256").update(readFileSync(path)).digest("hex"),
    digest,
    path,
  );
for (const path of ["node_modules", "functions/node_modules"])
  symlinkSync(resolve(path), dir + "/" + path);
console.log(
  "source manifest",
  hash.digest("hex"),
  "Firebase defaults replaced once",
);
for (const name of ["billing", "http", "service", "outbox", "billing-webhook"])
  console.log(name, hashes.get("functions/src/automotive/" + name + ".ts"));
