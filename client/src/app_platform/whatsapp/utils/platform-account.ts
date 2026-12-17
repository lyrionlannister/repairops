import type {
  WhatsappPlatformAccount,
  WhatsappPlatformAccountField,
  WhatsappPlatformAccountForm,
} from "../types/whatsapp-platform-account";

export const PLATFORM_ACCOUNT_FIELDS: WhatsappPlatformAccountField[] = [
  { key: "wabaId", label: "WABA ID", secret: false },
  { key: "phoneNumberId", label: "Phone Number ID", secret: false },
  { key: "appId", label: "App ID de Meta", secret: false },
  { key: "accessToken", label: "Access Token", secret: true },
  { key: "appSecret", label: "App Secret", secret: true },
  { key: "webhookVerifyToken", label: "Token de verificación del webhook", secret: true },
];

export const formFromAccount = (account: WhatsappPlatformAccount | null): WhatsappPlatformAccountForm => ({
  wabaId: account?.wabaId ?? "",
  phoneNumberId: account?.phoneNumberId ?? "",
  appId: account?.appId ?? "",
  accessToken: "",
  appSecret: "",
  webhookVerifyToken: "",
});

// Un secreto vacío no se envía: el backend conserva el guardado.
export const payloadFromForm = (form: WhatsappPlatformAccountForm): Partial<WhatsappPlatformAccountForm> =>
  Object.fromEntries(Object.entries(form).filter(([, value]) => value.trim() !== ""));

export const secretHint = (account: WhatsappPlatformAccount | null, key: string): string | undefined =>
  account?.secretKeys.includes(key) ? "Guardado. Déjalo vacío para conservarlo." : "Sin guardar";
