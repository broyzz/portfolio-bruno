import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// O resultado vai para public/app com nomes fixos, porque o HTML é montado pelo FastAPI.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/app/",
  publicDir: false,
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    outDir: "../public/app",
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      input: { site: "src/site.tsx", painel: "src/painel.tsx" },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name].js",
        assetFileNames: "estilo[extname]",
      },
    },
  },
})
