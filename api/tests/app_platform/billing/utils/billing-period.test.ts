import { describe, expect, it } from "vitest";
import { addBillingInterval } from "../../../../src/app_platform/billing/utils/billing-period.js";

describe("addBillingInterval", () => {
  it.each([
    ["2026-01-15T10:00:00.000Z", "month", "2026-02-15T10:00:00.000Z"],
    ["2026-01-31T10:00:00.000Z", "month", "2026-02-28T10:00:00.000Z"],
    ["2028-01-31T10:00:00.000Z", "month", "2028-02-29T10:00:00.000Z"],
    ["2026-12-31T10:00:00.000Z", "month", "2027-01-31T10:00:00.000Z"],
    ["2028-02-29T10:00:00.000Z", "year", "2029-02-28T10:00:00.000Z"],
  ] as const)("%s + %s = %s", (from, interval, expected) => {
    expect(addBillingInterval(new Date(from), interval).toISOString()).toBe(expected);
  });
});
