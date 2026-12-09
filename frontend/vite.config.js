import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 5174,
    // The Claude Agent SDK runs in the backend (FastAPI on :8000). The browser only talks to /api.
    proxy: { "/api": "http://localhost:8000", "/health": "http://localhost:8000" },
  },
  build: { chunkSizeWarningLimit: 2500 },
});
