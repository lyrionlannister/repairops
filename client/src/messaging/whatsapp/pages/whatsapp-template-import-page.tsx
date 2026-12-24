import { Download } from "lucide-react";
import { PageShell } from "@common/components/page-shell/page-shell";
import { Alert } from "@ui/alert/alert";
import { Button } from "@ui/button/button";
import { EmptyState } from "@ui/table/empty-state";
import { TemplateImportList } from "../components/template-import-list";
import { useTemplateImportPage } from "../hooks/use-template-import-page";

export const WhatsappTemplateImportPage = () => {
  const page = useTemplateImportPage();

  return (
    <PageShell
      title="Importar plantillas de la plataforma"
      description="Elige cuáles copiar a tu cuenta. Se envían a Meta para revisión en tu WABA y después las puedes editar."
    >
      {page.failed.length > 0 && (
        <Alert
          variant="warning"
          title="Algunas plantillas no se importaron"
          message={page.failed.map((f) => `${f.key} (${f.language}): ${f.error}`).join(" · ")}
        />
      )}
      {page.loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : page.templates.length === 0 ? (
        <EmptyState icon={<Download />} title="Ya tienes todas las plantillas de la plataforma." />
      ) : (
        <TemplateImportList templates={page.templates} selected={page.selected} disabled={page.importing} onToggle={page.toggle} />
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={page.cancel} disabled={page.importing} className="w-full sm:w-auto">
          Volver
        </Button>
        <Button variant="primary" onClick={page.submit} disabled={page.importing || page.selected.size === 0} className="w-full sm:w-auto">
          {page.importing ? "Importando..." : `Importar ${page.selected.size || ""}`.trim()}
        </Button>
      </div>
    </PageShell>
  );
};
