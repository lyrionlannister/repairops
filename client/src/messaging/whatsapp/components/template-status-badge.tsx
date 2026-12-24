import type { FC } from "react";
import { Badge } from "@ui/badge/badge";
import { STATUS_BADGE } from "../utils/format";
import type { TemplateStatusBadgeProps } from "../props/template-status-badge-props";

export const TemplateStatusBadge: FC<TemplateStatusBadgeProps> = ({ sync }) => {
  if (!sync) return <span className="text-xs text-gray-400">Sin registrar en Meta</span>;
  const badge = STATUS_BADGE[sync.status];
  return (
    <div className="flex flex-col items-end gap-1 xl:items-start">
      <Badge color={badge.color}>{badge.label}</Badge>
      {sync.rejectedReason && <span className="text-xs text-error-500">Motivo: {sync.rejectedReason}</span>}
      {sync.qualityScore && sync.qualityScore !== "UNKNOWN" && (
        <span className="text-xs text-gray-400">Calidad: {sync.qualityScore}</span>
      )}
    </div>
  );
};
