import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800 },   // one ~650 kB bundle (≈200 kB gzipped) is fine for now
});
