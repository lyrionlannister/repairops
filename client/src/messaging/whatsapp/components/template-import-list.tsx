import type { FC } from "react";
import { CheckboxField } from "@ui/checkbox/checkbox-field";
import { CATEGORY_LABEL } from "../utils/format";
import { TemplateStatusBadge } from "./template-status-badge";
import type { TemplateImportListProps } from "../props/template-import-list-props";

export const TemplateImportList: FC<TemplateImportListProps> = ({ templates, selected, disabled, onToggle }) => (
  <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-white/3">
    {templates.map((template) => (
      <li key={template.id} className="flex flex-col gap-2 px-5 py-4 md:flex-row md:items-center md:justify-between">
        <CheckboxField
          checked={selected.has(template.id)}
          onChange={() => onToggle(template.id)}
          label={`${template.key} · ${template.language} · ${CATEGORY_LABEL[template.category]}`}
          disabled={disabled}
        />
        <TemplateStatusBadge sync={template.sync} />
      </li>
    ))}
  </ul>
);
