export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  children: React.ReactNode;
  showCloseButton?: boolean;
  isFullscreen?: boolean;
}
