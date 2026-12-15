import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSession } from "./auth.js";
import { config } from "./config.js";
import { connectDb, ensureAdmin } from "./db.js";
import routes from "./routes.js";

const app = express();
app.use(cors({ origin: config.clientOrigin, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(readSession);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api", routes);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "No existe" });
});

function clientDist() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "../../client/dist"),
    path.resolve(here, "../client/dist"),
    path.resolve(process.cwd(), "client/dist"),
    path.resolve(process.cwd(), "../client/dist"),
  ];
  return candidates.find((candidate) => fs.existsSync(path.join(candidate, "index.html"))) ?? null;
}

const dist = clientDist();
if (dist) {
  app.use(express.static(dist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(dist, "index.html"));
  });
}

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  if (res.headersSent) return;
  res.status(500).json({ error: "Error interno" });
});

if (config.isProd && config.jwtSecret === "dev-only-change-me") {
  console.warn("JWT_SECRET sigue siendo el valor de desarrollo");
}

await connectDb();
await ensureAdmin();
app.listen(config.port, () => {
  console.log(`Amigo Invisible escuchando en el puerto ${config.port}`);
  console.log(
    config.notificationsUrl && config.notificationsKey
      ? "Avisos: servicio configurado"
      : "Avisos: faltan NOTIFICATIONS_SERVICE_URL o NOTIFICATIONS_SERVICE_API_KEY",
  );
});
