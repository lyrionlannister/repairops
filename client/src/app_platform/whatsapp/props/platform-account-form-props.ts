import type {
  WhatsappPlatformAccount,
  WhatsappPlatformAccountForm,
} from "../types/whatsapp-platform-account";

export interface PlatformAccountFormProps {
  account: WhatsappPlatformAccount | null;
  form: WhatsappPlatformAccountForm;
  onFormChange: (form: WhatsappPlatformAccountForm) => void;
  saving: boolean;
  error: string | null;
  saved: boolean;
  onSubmit: (event: React.SubmitEvent<HTMLFormElement>) => void;
}
