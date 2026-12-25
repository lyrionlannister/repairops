import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import {
  verifyWompiEventMiddleware,
  type WompiEventRequest,
} from "../../../../src/app_platform/billing/middlewares/verify-wompi-event.middleware.js";
import { setWompiTestEnv } from "../../../support/wompi-client.mock.js";

describe("verifyWompiEventMiddleware", () => {
  beforeAll(() => setWompiTestEnv());

  const body = (checksum?: string) => {
    const timestamp = 1781055385;
    const tx = { id: "tx-1", status: "APPROVED", amount_in_cents: 5343100 };
    return {
      event: "transaction.updated",
      data: { transaction: tx },
      signature: {
        properties: ["transaction.id", "transaction.status", "transaction.amount_in_cents"],
        checksum:
          checksum ??
          createHash("sha256")
            .update(`tx-1APPROVED5343100${timestamp}${process.env.WOMPI_EVENTS_SECRET}`)
            .digest("hex"),
      },
      timestamp,
    };
  };

  const run = (payload: unknown) => {
    const req = { body: payload } as WompiEventRequest;
    const res = { sendStatus: vi.fn() } as unknown as Response;
    const next = vi.fn();
    verifyWompiEventMiddleware(req, res, next);
    return { req, res, next };
  };

  it("deja pasar un evento con firma válida", () => {
    const { req, next, res } = run(body());
    expect(next).toHaveBeenCalledOnce();
    expect(res.sendStatus).not.toHaveBeenCalled();
    expect(req.wompiEvent?.event).toBe("transaction.updated");
  });

  it("rechaza con 401 un evento con firma inválida", () => {
    const { next, res } = run(body("0".repeat(64)));
    expect(next).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(401);
  });

  it("rechaza con 400 un cuerpo sin firma", () => {
    const { next, res } = run({ event: "transaction.updated" });
    expect(next).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(400);
  });
});
