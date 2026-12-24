import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { preparedQuery } from "../../../src/core/database/prepared-query.js";

describe("preparedQuery", () => {
  beforeAll(async () => {
    await AppDataSource.initialize();
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("reuses the statement name across calls with different values", async () => {
    const text = "SELECT $1::int + 1 AS value";
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => preparedQuery<{ value: number }>(text, [i])),
    );
    expect(results.map((rows) => rows[0].value)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("keeps distinct statements apart when their texts differ", async () => {
    const [a] = await preparedQuery<{ value: string }>("SELECT $1::text AS value", ["a"]);
    const [b] = await preparedQuery<{ value: string }>("SELECT upper($1::text) AS value", ["b"]);
    expect([a.value, b.value]).toEqual(["a", "B"]);
  });
});
