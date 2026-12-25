import type { WompiAcceptance, WompiCardForm as WompiCardFormData } from "../types/wompi";

export interface WompiCardFormProps {
  card: WompiCardFormData;
  acceptance: WompiAcceptance | null;
  acceptedTerms: boolean;
  acceptedPersonalData: boolean;
  saving: boolean;
  canCancel: boolean;
  onChange: (field: keyof WompiCardFormData, value: string) => void;
  onAcceptTerms: (value: boolean) => void;
  onAcceptPersonalData: (value: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
}
