import type { WhatsappPackageOption, WhatsappPackageSize } from "../types/whatsapp-package";

export interface WhatsappPackagesSectionProps {
  packages: WhatsappPackageOption[];
  loading: boolean;
  buyingSize: WhatsappPackageSize | null;
  canManage: boolean;
  onBuy: (size: WhatsappPackageSize) => void;
  onOpenSubscription: () => void;
}
