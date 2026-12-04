import express from "express";
import http from "node:http";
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
    res
      .status(502)
      .json({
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
app.get("*", (_req, res) => res.sendFile(resolve(directory, "index.csr.html")));
const server = app.listen(5010, "127.0.0.1", () =>
  console.log("Frozen production build at http://127.0.0.1:5010"),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => server.close(() => process.exit(0)));
