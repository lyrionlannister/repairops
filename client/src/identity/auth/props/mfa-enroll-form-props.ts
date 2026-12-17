export interface MfaEnrollFormProps {
  // Se llama cuando el usuario ya guardó sus códigos de recuperación.
  onDone: () => void;
  doneLabel?: string;
}
