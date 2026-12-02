import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // changes with every build, so data files are re-fetched after each deploy instead of coming from the browser's cache
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  build: { chunkSizeWarningLimit: 800 },   // one ~650 kB bundle (≈200 kB gzipped) is fine for now
});
