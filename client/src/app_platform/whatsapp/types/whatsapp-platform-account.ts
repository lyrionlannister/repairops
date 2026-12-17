export interface WhatsappPlatformAccount {
  wabaId: string;
  phoneNumberId: string;
  appId: string | null;
  displayPhoneNumber: string | null;
  secretKeys: string[];
}

export interface WhatsappPlatformAccountForm {
  wabaId: string;
  phoneNumberId: string;
  appId: string;
  accessToken: string;
  appSecret: string;
  webhookVerifyToken: string;
}

export type WhatsappPlatformSecretKey = "accessToken" | "appSecret" | "webhookVerifyToken";

export interface WhatsappPlatformAccountField {
  key: keyof WhatsappPlatformAccountForm;
  label: string;
  secret: boolean;
}
