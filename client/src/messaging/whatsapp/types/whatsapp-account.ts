export interface WhatsappAccountStatus {
  status: "connected" | "disconnected";
  ownedByPlatform: boolean;
  displayPhoneNumber: string | null;
}

export interface ConnectWhatsappAccountInput {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
  appId: string;
  appSecret: string;
  webhookVerifyToken: string;
}
