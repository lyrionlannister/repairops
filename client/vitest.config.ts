import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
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
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // El unico test que habia (dashboard-metrics) quedo obsoleto: el dashboard
    // ya se calcula en el servidor. Sin esto, "no test files" hace fallar el CI.
    passWithNoTests: true,
  },
});
