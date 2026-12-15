import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
dotenv.config({ path: path.join(root, ".env") });
dotenv.config({ path: path.join(root, "server/.env") });

function mongoUri() {
  const raw = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/amigo-invisible";
  try {
    const parsed = new URL(raw);
    if (parsed.pathname === "/" || parsed.pathname === "") {
      parsed.pathname = "/amigo-invisible";
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

export const config = {
  port: Number(process.env.PORT || 3000),
  mongoUri: mongoUri(),
  jwtSecret: process.env.JWT_SECRET || "dev-only-change-me",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  publicUrl: (process.env.APP_PUBLIC_URL || "http://localhost:5173").replace(/\/$/, ""),
  notificationsUrl: (process.env.NOTIFICATIONS_SERVICE_URL || "").replace(/\/$/, ""),
  notificationsKey: process.env.NOTIFICATIONS_SERVICE_API_KEY || "",
  notificationsSource: process.env.NOTIFICATIONS_SOURCE || "amigo-invisible",
  notificationsCustomerId: process.env.NOTIFICATIONS_CUSTOMER_ID || "bubu",
  adminUsername: (process.env.ADMIN_USERNAME || "").trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || "",
  adminName: (process.env.ADMIN_NAME || "Admin").trim(),
  isProd: process.env.NODE_ENV === "production",
};

export const TEXT_LIMIT = 280;
export const IMAGE_LIMIT_BYTES = 2 * 1024 * 1024;
