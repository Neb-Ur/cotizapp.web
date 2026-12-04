import express from "express";
import http from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const app = express();
app.get("/__/firebase/init.json", (_req, res) =>
  res.json({
    apiKey: "local-validation-key",
    projectId: "cotizapp-d71c8",
    authDomain: "cotizapp-d71c8.firebaseapp.com",
  }),
);
app.use("/api", (req, res) => {
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port: 5011,
      path: "/api" + req.url,
      method: req.method,
      headers: { ...req.headers, host: "127.0.0.1:5011" },
    },
    (response) => {
      res.writeHead(response.statusCode || 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on("error", () =>
    res.status(502).json({
      ok: false,
      error: {
        code: "VALIDATION_API_UNAVAILABLE",
        message: "Inicia la API local de validación.",
      },
    }),
  );
  req.pipe(upstream);
});
const directory = resolve("dist/cotizacion-web/browser");
app.use(express.static(directory, { index: false }));
app.get("*", (_req, res) => {
  const html = readFileSync(resolve(directory, "index.csr.html"), "utf8");
  res
    .type("html")
    .send(
      html.replace(
        "</head>",
        '<script>window.__FIREBASE_AUTH_EMULATOR_URL__="http://127.0.0.1:9099";</script></head>',
      ),
    );
});
const server = app.listen(
  Number(process.env.AUTO_VALIDATION_PORT || 5010),
  "127.0.0.1",
  () => console.log("Frozen production build on local validation port"),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => server.close(() => process.exit(0)));
