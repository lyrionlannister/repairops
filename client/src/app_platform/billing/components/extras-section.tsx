import type { FC } from "react";
import { useExtras } from "../hooks/use-extras";
import { ExtrasForm } from "./extras-form";
import type { ExtrasSectionProps } from "../props/extras-section-props";

export const ExtrasSection: FC<ExtrasSectionProps> = ({ billing, canManage }) => {
  const extras = useExtras(billing);
  if (extras.options.length === 0) return null;
  return (
    <ExtrasForm
      {...extras}
      canManage={canManage}
      onKind={extras.setKind}
      onQuantity={extras.setQuantity}
      onBuy={extras.buy}
    />
  );
};
