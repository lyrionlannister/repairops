import type { FC } from "react";
import { Download, MessageCircle, Plus, RefreshCw } from "lucide-react";

import { Alert } from "@ui/alert/alert";
import { Button } from "@ui/button/button";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { EmptyState } from "@ui/table/empty-state";

import { useWhatsappTemplatesSection } from "../hooks/use-whatsapp-templates-section";
import { WhatsappTemplateTable } from "./whatsapp-template-table";
import type { WhatsappTemplatesSectionProps } from "../props/whatsapp-templates-section-props";

export const WhatsappTemplatesSection: FC<WhatsappTemplatesSectionProps> = ({ scope, title, description, readOnlyNotice }) => {
  const section = useWhatsappTemplatesSection(scope);

  return (
    <section className="shrink-0 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 md:flex-row md:items-center md:justify-between dark:border-gray-800">
        <div>
          <h2 className="text-sm font-medium text-gray-700 dark:text-gray-300">{title}</h2>
          <p className="text-xs text-gray-400">{description}</p>
        </div>
        {section.editable && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={section.resync} disabled={section.busy} className="w-full sm:w-auto">
              <RefreshCw className={`mr-1.5 size-4 ${section.busy ? "animate-spin" : ""}`} />
              Resincronizar
            </Button>
            {section.canImport && (
              <Button variant="outline" onClick={section.importFromPlatform} className="w-full sm:w-auto">
                <Download className="mr-1.5 size-4" />
                Importar de la plataforma
              </Button>
            )}
            <Button variant="primary" onClick={section.create} className="w-full sm:w-auto">
              <Plus className="mr-1.5 size-4" />
              Nueva plantilla
            </Button>
          </div>
        )}
      </div>

      {!section.editable && readOnlyNotice && !section.loading && (
        <div className="px-5 pt-4">
          <Alert variant="info" title="Plantillas de la plataforma" message={readOnlyNotice} />
        </div>
      )}

      {section.loading ? (
        <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">Cargando...</div>
      ) : section.templates.length === 0 ? (
        <EmptyState icon={<MessageCircle />} title="Sin plantillas todavía." />
      ) : (
        <WhatsappTemplateTable
          templates={section.templates}
          editable={section.editable}
          onEdit={section.edit}
          onDelete={section.requestDelete}
        />
      )}

      <ConfirmModal
        isOpen={!!section.deleting}
        title="Borrar plantilla"
        message={`¿Borrar "${section.deleting?.key}" (${section.deleting?.language})? Se borra también en Meta y deja de usarse en los eventos que la tengan asignada.`}
        confirmLabel="Borrar"
        danger
        loading={section.busy}
        onConfirm={section.confirmDelete}
        onClose={section.cancelDelete}
      />
    </section>
  );
};
