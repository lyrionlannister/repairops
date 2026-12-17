export interface BrandPalette {
  base: string;
  dark: string;
  mid: string;
  footer: string;
  light: string;
  border: string;
  onBrand: string;
}

export interface LocalRecord {
  id: string;
  name?: string;
  address?: string;
  phone?: string;
  logo?: string;
  // Folios y tope de caja solo llegan con local.manage (OWASP B7): el resto
  // de roles recibe la vista pública de GET /local sin estos campos.
  nextControlNumber?: number;
  nextSaleNumber?: number;
  nextReturnNumber?: number;
  nextQuoteNumber?: number;
  nextCutNumber?: number;
  nextCountNumber?: number;
  maxUnauthorizedCashVariance?: number;
  cashRoundingUnit: number;
  currency: string;
  defaultTicketSize: TicketSize;
  warrantyClause?: string | null;
  brandColor?: string | null;
  timeZone: string;
  brandPalette: BrandPalette;
  taxRatePercent: number;
  maxDiscountPercentByRole: Record<string, number>;
  updatedAt: string;
}

export type TicketSize = "58mm" | "80mm" | "letter";

export type FolioField =
  | "nextControlNumber"
  | "nextSaleNumber"
  | "nextReturnNumber"
  | "nextQuoteNumber"
  | "nextCutNumber"
  | "nextCountNumber";

export interface FolioFieldConfig {
  name: FolioField;
  label: string;
}
