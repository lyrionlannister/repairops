import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useWhatsappTemplateApi } from "./use-whatsapp-template-api";
import { templatePaths } from "../utils/template-editor";
import type { TemplateScope, WhatsappTemplate } from "../types/whatsapp-template";

export const useWhatsappTemplatesSection = (scope: TemplateScope) => {
  const api = useWhatsappTemplateApi(scope);
  const navigate = useNavigate();
  const paths = templatePaths(scope);
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [editable, setEditable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<WhatsappTemplate | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const list = await api.list();
    if (list) {
      setTemplates(list.templates);
      setEditable(list.editable);
    }
    setLoading(false);
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const resync = async () => {
    setBusy(true);
    const synced = await api.resync();
    if (synced) setTemplates(synced);
    setBusy(false);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    if (await api.remove(deleting.id)) setTemplates((prev) => prev.filter((t) => t.id !== deleting.id));
    setBusy(false);
    setDeleting(null);
  };

  return {
    templates,
    editable,
    loading,
    busy,
    deleting,
    canImport: scope === "tenant" && editable,
    create: () => navigate(paths.create),
    importFromPlatform: () => navigate(paths.import),
    edit: (template: WhatsappTemplate) => navigate(paths.edit(template.id)),
    requestDelete: setDeleting,
    cancelDelete: () => setDeleting(null),
    confirmDelete,
    resync,
  };
};
