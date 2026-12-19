import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import express from "express";
import { PGlite } from "@electric-sql/pglite";
import { AutoService } from "../lib/automotive/service.js";
import { createAutoApp } from "../lib/automotive/http.js";
import { automotiveMigrationPlan } from "./lib/automotive-migrations.mjs";
import {
  applySchemaMigrations,
  HISTORICAL_MIGRATIONS,
} from "./lib/schema-migrations.mjs";

// Public UI preview with the actual API and an empty in-memory database.
const root = resolve(process.argv[2] || "dist/cotizacion-web/browser");
const html = (await readFile(resolve(root, "index.html"), "utf8")).replace(
  "<head>",
  `<head><script>
    window.__FIREBASE_CONFIG__ = {apiKey: 'preview-only', projectId: 'demo-trovio-local', authDomain: 'localhost'};
    window.__FIREBASE_AUTH_EMULATOR_URL__ = window.location.origin;
  </script>`,
);
const db = new PGlite();
const query = (sql, args) => db.query(sql, args);
const client = {
  query: async (sql, args) =>
    args ? query(sql, args) : (await db.exec(sql)).at(-1),
};
await applySchemaMigrations(client, {
  migrations: automotiveMigrationPlan(
    [...HISTORICAL_MIGRATIONS, "025-compact-schema.sql"],
    [],
    true,
  ),
});
const service = new AutoService({ query });
const api = createAutoApp(service, async () => {
  throw new Error("PREVIEW_READ_ONLY");
});
const app = express();
app.use((req, res, next) => {
  if (!["GET", "HEAD"].includes(req.method)) {
    res.status(403).json({
      ok: false,
      error: { message: "Vista previa local de solo lectura." },
    });
    return;
  }
  next();
});
app.use(api);
app.get(["/", "/index.html"], (_req, res) => res.type("html").send(html));
app.use(express.static(root, { index: false }));
app.get("*", (req, res) => {
  if (
    req.path.startsWith("/api/") ||
    req.path.startsWith("/__/") ||
    req.path.startsWith("/identitytoolkit.googleapis.com/")
  )
    return res.status(404).json({ ok: false });
  return res.type("html").send(html);
});
const server = app.listen(5029, "127.0.0.1", () => {
  console.log(
    "Vista previa local de solo lectura: http://127.0.0.1:5029/publicar-mi-negocio",
  );
});
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () =>
    server.close(() => void db.close().then(() => process.exit(0))),
  );
}
