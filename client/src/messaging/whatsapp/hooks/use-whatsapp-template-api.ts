import { useMemo } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type {
  PreparedTemplateHeader,
  TemplateImportResult,
  TemplateScope,
  WhatsappTemplate,
  WhatsappTemplateList,
  WhatsappTemplatePayload,
} from "../types/whatsapp-template";

const BASE_PATH: Record<TemplateScope, string> = {
  platform: "/platform/whatsapp-templates",
  tenant: "/whatsapp/templates",
};

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const useWhatsappTemplateApi = (scope: TemplateScope) => {
  const { apiClient } = useApiClient();

  return useMemo(() => {
    const base = BASE_PATH[scope];
    const call = async <T>(path: string, init?: RequestInit): Promise<T | null> => {
      const res = await apiClient(`${base}${path}`, init).catch(() => null);
      if (!res?.ok) return null;
      return res.status === 204 ? (true as T) : ((await res.json()) as T);
    };

    return {
      list: async (): Promise<WhatsappTemplateList | null> => {
        const body = await call<WhatsappTemplate[] | WhatsappTemplateList>("");
        if (!body) return null;
        return Array.isArray(body) ? { editable: true, templates: body } : body;
      },
      create: (payload: WhatsappTemplatePayload) => call<WhatsappTemplate>("", json("POST", payload)),
      update: (id: string, payload: WhatsappTemplatePayload) =>
        call<WhatsappTemplate>(`/${id}`, json("PATCH", { components: payload.components, headerValue: payload.headerValue })),
      remove: (id: string) => call<true>(`/${id}`, { method: "DELETE" }),
      resync: () => call<WhatsappTemplate[]>("/resync", { method: "POST" }),
      uploadHeader: (file: File) =>
        call<PreparedTemplateHeader>("/header-media", {
          method: "POST",
          headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) },
          body: file,
        }),
      importable: () => call<WhatsappTemplate[]>("/importable"),
      importTemplates: (catalogEntryIds: string[]) =>
        call<TemplateImportResult>("/import", json("POST", { catalogEntryIds })),
    };
  }, [apiClient, scope]);
};
