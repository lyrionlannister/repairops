import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useWhatsappTemplateApi } from "./use-whatsapp-template-api";
import { templatePaths } from "../utils/template-editor";
import type { TemplateImportFailure, WhatsappTemplate } from "../types/whatsapp-template";

export const useTemplateImportPage = () => {
  const api = useWhatsappTemplateApi("tenant");
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [failed, setFailed] = useState<TemplateImportFailure[]>([]);

  useEffect(() => {
    void api.importable().then((list) => {
      setTemplates(list ?? []);
      setLoading(false);
    });
  }, [api]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = async () => {
    setImporting(true);
    const result = await api.importTemplates([...selected]);
    setImporting(false);
    if (!result) return;
    if (result.failed.length === 0) {
      navigate(templatePaths("tenant").home);
      return;
    }
    setFailed(result.failed);
    setTemplates((await api.importable()) ?? []);
    setSelected(new Set());
  };

  return {
    templates,
    selected,
    loading,
    importing,
    failed,
    toggle,
    submit,
    cancel: () => navigate(templatePaths("tenant").home),
  };
};
