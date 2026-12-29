import type { CardForm, TokenizationData } from "../types/payment-method";

export interface CardFormProps {
  card: CardForm;
  data: TokenizationData;
  acceptedTerms: boolean;
  acceptedPersonalData: boolean;
  saving: boolean;
  onChange: (field: keyof CardForm, value: string) => void;
  onAcceptTerms: (value: boolean) => void;
  onAcceptPersonalData: (value: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
}
