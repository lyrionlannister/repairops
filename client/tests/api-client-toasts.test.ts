// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApiClient } from "../src/core/common/hooks/use-api-client";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("../src/core/common/hooks/use-toast", () => ({ useToast: () => ({ showToast }) }));
vi.hoisted(() => vi.stubEnv("VITE_API_BASE_URL", "/api/v1"));

afterEach(() => {
  showToast.mockClear();
  vi.unstubAllGlobals();
});

const call = async (status: number, path: string, method = "GET") => {
  vi.stubGlobal("fetch", async () => Response.json({ error: `fallo ${path}` }, { status }));
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(MemoryRouter, null, children);
  const { result } = renderHook(() => useApiClient(), { wrapper });
  await result.current.apiClient(path, { method });
};

describe("toasts de cobro", () => {
  it("no avisa el 404 del perfil fiscal sin guardar", async () => {
    await call(404, "/billing/fiscal-profile");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("no avisa en cada intento de refresh fallido", async () => {
    await call(500, "/billing/payment-method/m1/refresh", "POST");
    expect(showToast).not.toHaveBeenCalled();
  });

  it("sí avisa los demás errores", async () => {
    await call(404, "/billing/payment-method");
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});
