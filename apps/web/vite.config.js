import { defineConfig } from "vite";
export default defineConfig({
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    rolldownOptions: {
      output: { entryFileNames: "admin.js", assetFileNames: "admin[extname]" },
    },
  },
});
