import { graphFetch } from "./graph-http.js";

// Shape minimo que este cliente necesita para hablar con Meta -- no depende
// de donde vive el catalogo (antes templates/catalog.ts, ahora
// WhatsappTemplateCatalogEntry, ver plan Fase 4 Checkpoint 7). Cualquier
// objeto con estos campos (el arreglo viejo o la Entity nueva) encaja.
export type TemplateDefinition = {
  metaName: string;
  category: string;
  language: string;
  text: string;
  variables: string[];
};

export type GraphTemplate = {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
};

export async function listTemplates(
  wabaId: string,
  accessToken: string,
): Promise<GraphTemplate[]> {
  const body = await graphFetch<{ data?: GraphTemplate[] }>(`/${wabaId}/message_templates?limit=200`, accessToken);
  return body.data ?? [];
}

// Editar una plantilla ya creada en Meta reinicia su revision (vuelve a
// PENDING) -- el caller (WhatsappTemplateCatalogService.update) es quien
// refleja eso en WhatsappTemplateStatus, este cliente solo habla con Meta.
export async function updateTemplate(
  metaTemplateId: string,
  accessToken: string,
  entry: TemplateDefinition,
): Promise<{ success: boolean }> {
  return graphFetch(`/${metaTemplateId}`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      category: entry.category,
      components: [
        {
          type: "BODY",
          text: entry.text,
          example: {
            body_text_named_params: entry.variables.map((name) => ({
              param_name: name,
              example: `ejemplo-${name}`,
            })),
          },
        },
      ],
    }),
  });
}

export async function deleteTemplate(
  wabaId: string,
  accessToken: string,
  metaName: string,
): Promise<{ success: boolean }> {
  return graphFetch(`/${wabaId}/message_templates?name=${encodeURIComponent(metaName)}`, accessToken, {
    method: "DELETE",
  });
}

export async function createTemplate(
  wabaId: string,
  accessToken: string,
  entry: TemplateDefinition,
): Promise<{ id: string; status: string; category: string }> {
  return graphFetch(`/${wabaId}/message_templates`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      name: entry.metaName,
      language: entry.language,
      category: entry.category,
      parameter_format: "NAMED",
      components: [
        {
          type: "BODY",
          text: entry.text,
          example: {
            body_text_named_params: entry.variables.map((name) => ({
              param_name: name,
              example: `ejemplo-${name}`,
            })),
          },
        },
      ],
    }),
  });
}
