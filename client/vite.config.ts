import path from "path";
import { writeFile } from "fs/promises";
import { brotliCompressSync, constants, gzipSync } from "zlib";
import { defineConfig, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";

// nginx sirve el .br o el .gz ya comprimido (client/nginx.conf); brotli q11 deja el
// arranque ~15% más chico que el gzip al vuelo y Cloudflare lo pasa tal cual.
const precompress = (): Plugin => ({
  name: "precompress",
  apply: "build",
  async writeBundle(options, bundle) {
    const files = Object.values(bundle).filter((file) => /\.(js|css)$/.test(file.fileName));
    await Promise.all(
      files.map(async (file) => {
        const source = file.type === "chunk" ? file.code : file.source;
        const target = path.join(options.dir ?? "dist", file.fileName);
        await writeFile(`${target}.br`, brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
        await writeFile(`${target}.gz`, gzipSync(source, { level: 9 }));
      }),
    );
  },
});

// Vite junta los <script type="module"> del HTML en una sola entrada: early-prefetch va como
// entrada propia de Rollup y aquí se le agrega su <script async> al head.
const earlyPrefetchScript = (): Plugin => ({
  name: "early-prefetch-script",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (_html, ctx) => {
      const chunk = Object.values(ctx.bundle ?? {}).find(
        (file) => file.type === "chunk" && file.isEntry && file.name === "early-prefetch",
      );
      if (!chunk) return [];
      return [
        {
          tag: "script",
          attrs: { type: "module", async: true, crossorigin: true, src: `/${chunk.fileName}` },
          injectTo: "head-prepend",
        },
      ];
    },
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), precompress(), earlyPrefetchScript()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@common": path.resolve(__dirname, "./src/core/common"),
      "@identity": path.resolve(__dirname, "./src/identity"),
      "@commerce": path.resolve(__dirname, "./src/commerce"),
      "@messaging": path.resolve(__dirname, "./src/messaging"),
      "@app-platform": path.resolve(__dirname, "./src/app_platform"),
      "@ui": path.resolve(__dirname, "./src/core/common/components/ui"),
      "@hooks": path.resolve(__dirname, "./src/core/common/hooks"),
      "@contexts": path.resolve(__dirname, "./src/core/common/contexts"),
      "@controller": path.resolve(__dirname, "./src/core/common/controllers"),
      "@types": path.resolve(__dirname, "./src/core/common/types"),
      "@website": path.resolve(__dirname, "./src/config/website"),
    },
  },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, "index.html"),
        "early-prefetch": path.resolve(__dirname, "src/app/early-prefetch.ts"),
      },
      output: {
        manualChunks: (id) => {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](\.pnpm[\\/])?(react-apexcharts|apexcharts)/.test(id)) return "charts";
          if (/[\\/]node_modules[\\/](\.pnpm[\\/])?(react|react-dom|react-router|scheduler)@/.test(id)) return "vendor-react";
          return undefined;
        },
      },
    },
  },
  server: {
    port: 4300,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
});
