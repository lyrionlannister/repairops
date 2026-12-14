import type { EMPTY_CONNECT_FORM } from "../utils/format";

export type ConnectAccountForm = typeof EMPTY_CONNECT_FORM;

export interface ConnectAccountField {
  key: keyof ConnectAccountForm;
  label: string;
  secret: boolean;
  hint?: string;
}
