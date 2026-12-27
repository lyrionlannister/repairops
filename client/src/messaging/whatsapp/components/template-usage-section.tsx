import type { FC } from "react";
import { Select } from "@ui/select/select";
import { Toggle } from "@ui/toggle/toggle";
import { useTemplateUsages } from "../hooks/use-template-usages";
import { usageOptions } from "../utils/template-usage";
import type { TemplateUsageSectionProps } from "../props/template-usage-section-props";

export const TemplateUsageSection: FC<TemplateUsageSectionProps> = ({ ownAccount }) => {
  const usages = useTemplateUsages();
  const options = usageOptions(usages.candidates);

  return (
    <section className="shrink-0 rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="border-b border-gray-100 px-5 py-4 dark:border-gray-800">
        <h2 className="text-sm font-medium text-gray-700 dark:text-gray-300">Envíos automáticos</h2>
        <p className="text-xs text-gray-400">
          {ownAccount
            ? "Qué plantilla de tu cuenta se envía en cada evento. Solo se envía si Meta ya la aprobó."
            : "Qué plantilla de la plataforma se envía en cada evento. Solo se envía si Meta ya la aprobó."}
        </p>
      </div>
      {usages.loading ? (
        <p className="p-5 text-sm text-gray-400">Cargando...</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {usages.triggers.map((trigger) => {
            const disabled = !usages.canEdit || usages.savingEvent === trigger.event;
            const selectedId = trigger.usage?.catalogEntryId ?? "";
            const enabled = trigger.usage?.enabled ?? false;
            return (
              <li key={trigger.event} className="grid grid-cols-1 gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center">
                <div>
                  <p className="text-sm font-medium text-gray-700 dark:text-gray-400">{trigger.label}</p>
                  <p className="text-xs text-gray-400">Variables: {trigger.variables.map((v) => `{{${v}}}`).join(", ")}</p>
                </div>
                <Select
                  value={selectedId}
                  onChange={(value) => usages.save(trigger.event, value, true)}
                  options={options}
                  placeholder="No enviar"
                  label={`Plantilla para ${trigger.label}`}
                  disabled={disabled}
                />
                <div className="flex min-h-11 items-center gap-2">
                  <Toggle ariaLabel={`Enviar ${trigger.label}`} checked={enabled} onChange={() => usages.save(trigger.event, selectedId, !enabled)} disabled={disabled || !selectedId} />
                  <span className="text-sm text-gray-500 dark:text-gray-400">{enabled ? "Activo" : "Apagado"}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
