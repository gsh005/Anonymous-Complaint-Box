import path from "node:path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

// Everything is bundled and self-hosted (spec rule 5): no CDN, no third-party fonts or scripts.
// The build goes straight into ccb/web/dist, which the complaint server serves under /static/.
const backend = "http://127.0.0.1:5000"
export default defineConfig({
  base: "/static/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  build: { outDir: "../ccb/web/dist", emptyOutDir: true, chunkSizeWarningLimit: 6000, assetsInlineLimit: 0 },
  worker: { format: "es" },
  server: {
    port: 5173,
    proxy: { "/api": backend, "/py": backend, "/committee/api": backend, "/models": backend },
  },
})
