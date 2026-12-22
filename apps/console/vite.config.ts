import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The engine is imported from its source. It fingerprints rule sets with
// node:crypto, which a browser doesn't have, so the page gets a small stand-in.
export default defineConfig({
  plugins: [react()],
  base: "./",
  resolve: { alias: { "node:crypto": fileURLToPath(new URL("./src/crypto.ts", import.meta.url)) } },
  server: { fs: { allow: ["../.."] } },
});
