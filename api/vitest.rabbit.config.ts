import { defineConfig } from "vitest/config";

/** Pruebas que necesitan un RabbitMQ real; `vitest.config.ts` las excluye. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.rabbit.test.ts"],
    setupFiles: ["tests/setup.ts"],
    globalSetup: ["tests/global-teardown.ts"],
    fileParallelism: false,
    pool: "vmThreads",
  },
});
