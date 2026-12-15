import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

function apiTarget() {
  if (process.env.API_PROXY) return process.env.API_PROXY;
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");
  try {
    const match = fs.readFileSync(envPath, "utf8").match(/^PORT=(\d+)/m);
    if (match) return `http://127.0.0.1:${match[1]}`;
  } catch {
    // The dev server falls back to port 3000 when there is no .env yet.
  }
  return "http://127.0.0.1:3000";
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": apiTarget(),
    },
  },
});
