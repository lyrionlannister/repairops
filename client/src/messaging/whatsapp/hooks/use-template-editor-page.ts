import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useWhatsappTemplateApi } from "./use-whatsapp-template-api";
import { EMPTY_TEMPLATE_FORM, formToPayload, templatePaths, templateToForm, templateVariables } from "../utils/template-editor";
import type { TemplateScope } from "../types/whatsapp-template";
import type { TemplateEditorField, TemplateEditorForm } from "../types/template-editor";

export const useTemplateEditorPage = (scope: TemplateScope) => {
  const api = useWhatsappTemplateApi(scope);
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const paths = templatePaths(scope);
  const [form, setForm] = useState<TemplateEditorForm>(EMPTY_TEMPLATE_FORM);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!id) return;
    void api.list().then((list) => {
      const template = list?.templates.find((t) => t.id === id);
      if (template) setForm(templateToForm(template));
      setLoading(false);
    });
  }, [api, id]);

  const setField: TemplateEditorField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const uploadHeader = async (file: File) => {
    setUploading(true);
    const prepared = await api.uploadHeader(file);
    if (prepared) setForm((prev) => ({ ...prev, headerHandle: prepared.headerHandle, headerValue: prepared.headerValue }));
    setUploading(false);
  };

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    const payload = formToPayload(form);
    const saved = id ? await api.update(id, payload) : await api.create(payload);
    setSaving(false);
    if (saved) navigate(paths.home);
  };

  return {
    isEdit: Boolean(id),
    form,
    variables: templateVariables(form),
    loading,
    saving,
    uploading,
    setField,
    uploadHeader,
    submit,
    cancel: () => navigate(paths.home),
  };
};
