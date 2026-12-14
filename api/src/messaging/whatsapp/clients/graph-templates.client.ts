import { graphFetch } from "./graph-http.js";
import type { TemplateComponent, TemplateDefinition } from "../types/whatsapp-template.types.js";

export type GraphTemplate = {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  rejected_reason?: string;
  quality_score?: { score?: string };
};

type GraphTemplatePage = { data?: GraphTemplate[]; paging?: { cursors?: { after?: string }; next?: string } };

const TEMPLATE_FIELDS = "id,name,status,category,language,rejected_reason,quality_score";
const MAX_PAGES = 20;

export async function listTemplates(wabaId: string, accessToken: string): Promise<GraphTemplate[]> {
  const templates: GraphTemplate[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const cursor = after ? `&after=${encodeURIComponent(after)}` : "";
    const body = await graphFetch<GraphTemplatePage>(
      `/${wabaId}/message_templates?fields=${TEMPLATE_FIELDS}&limit=200${cursor}`,
      accessToken,
    );
    templates.push(...(body.data ?? []));
    after = body.paging?.cursors?.after;
    if (!body.paging?.next || !after) break;
  }
  return templates;
}

const parameterFormat = (definition: Pick<TemplateDefinition, "category">) =>
  definition.category === "AUTHENTICATION" ? {} : { parameter_format: "NAMED" };

export async function createTemplate(
  wabaId: string,
  accessToken: string,
  definition: TemplateDefinition,
): Promise<{ id: string; status: string; category: string }> {
  return graphFetch(`/${wabaId}/message_templates`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      name: definition.metaName,
      language: definition.language,
      category: definition.category,
      ...parameterFormat(definition),
      components: definition.components,
    }),
  });
}

// Editar una plantilla ya creada en Meta reinicia su revisión (vuelve a PENDING).
export async function updateTemplate(
  metaTemplateId: string,
  accessToken: string,
  definition: Pick<TemplateDefinition, "category"> & { components: TemplateComponent[] },
): Promise<{ success: boolean }> {
  return graphFetch(`/${metaTemplateId}`, accessToken, {
    method: "POST",
    body: JSON.stringify({ category: definition.category, ...parameterFormat(definition), components: definition.components }),
  });
}

// Con hsm_id solo se borra ese idioma; sin él, Meta borra todos los idiomas del nombre.
export async function deleteTemplate(
  wabaId: string,
  accessToken: string,
  metaName: string,
  metaTemplateId: string | null,
): Promise<{ success: boolean }> {
  const hsm = metaTemplateId ? `&hsm_id=${encodeURIComponent(metaTemplateId)}` : "";
  return graphFetch(`/${wabaId}/message_templates?name=${encodeURIComponent(metaName)}${hsm}`, accessToken, {
    method: "DELETE",
  });
}
