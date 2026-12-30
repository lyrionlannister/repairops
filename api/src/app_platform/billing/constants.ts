/** Tamaños de los paquetes de mensajes de WhatsApp que se venden, en mensajes. */
export const WHATSAPP_PACKAGE_SIZES = [500, 1000, 2500] as const;

export type WhatsappPackageSize = (typeof WHATSAPP_PACKAGE_SIZES)[number];
