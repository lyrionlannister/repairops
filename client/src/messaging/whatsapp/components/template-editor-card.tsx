import type { FC } from "react";
import type { TemplateEditorCardProps } from "../props/template-editor-card-props";

export const TemplateEditorCard: FC<TemplateEditorCardProps> = ({ title, children }) => (
  <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-white/3">
    <h2 className="mb-4 text-sm font-medium text-gray-700 dark:text-gray-300">{title}</h2>
    {children}
  </div>
);
