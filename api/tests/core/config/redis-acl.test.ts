import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dockerfile = readFileSync(new URL("../../../../infra/redis/Dockerfile", import.meta.url), "utf8");

describe("ACL del usuario de Redis de la API", () => {
  it("permite el lock de la publicación del outbox de cobro", () => {
    expect(dockerfile).toMatch(/ ~billing_outbox_lock /);
  });
});
