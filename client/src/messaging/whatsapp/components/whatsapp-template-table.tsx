import type { FC } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { ScrollTable } from "@ui/table/scroll-table";
import { CATEGORY_LABEL, formatSyncedAt } from "../utils/format";
import { TemplateStatusBadge } from "./template-status-badge";
import type { WhatsappTemplateTableProps } from "../props/whatsapp-template-table-props";

const TH = "px-5 py-3 text-left font-medium text-gray-500 dark:text-gray-400";

export const WhatsappTemplateTable: FC<WhatsappTemplateTableProps> = ({ templates, editable, onEdit, onDelete }) => (
  <ScrollTable
    header={
      <tr>
        <th className={TH}>Plantilla</th>
        <th className={TH}>Categoría</th>
        <th className={TH}>Estado en Meta</th>
        <th className={TH}>Última sincronización</th>
        {editable && <th className={TH}>Acciones</th>}
      </tr>
    }
  >
    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
      {templates.map((template) => (
        <tr key={template.id}>
          <td className="px-5 py-4 text-gray-700 dark:text-gray-300">
            <div className="min-w-0 text-right xl:text-left">
              <div className="font-medium break-all">{template.key}</div>
              <div className="text-xs break-all text-gray-400">
                {template.metaName} · {template.language}
              </div>
              {template.importedFromId && <div className="text-xs text-gray-400">Importada de la plataforma</div>}
            </div>
          </td>
          <td className="px-5 py-4 text-gray-500 dark:text-gray-400">{CATEGORY_LABEL[template.category]}</td>
          <td className="px-5 py-4">
            <TemplateStatusBadge sync={template.sync} />
          </td>
          <td className="px-5 py-4 text-xs text-gray-400">{formatSyncedAt(template.sync?.lastSyncedAt)}</td>
          {editable && (
            <td className="px-5 py-4">
              <div className="flex justify-end gap-2 xl:justify-start">
                <button
                  type="button"
                  onClick={() => onEdit(template)}
                  className="flex size-11 items-center justify-center rounded-lg text-gray-400 hover:text-brand-500"
                  aria-label={`Editar ${template.key}`}
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(template)}
                  className="flex size-11 items-center justify-center rounded-lg text-gray-400 hover:text-error-500"
                  aria-label={`Borrar ${template.key}`}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </td>
          )}
        </tr>
      ))}
    </tbody>
  </ScrollTable>
);
