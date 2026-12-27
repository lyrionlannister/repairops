export interface CustomerRecordActions {
  canEdit: boolean;
  canDelete: boolean;
  onOpen: (path: string) => void;
  onRequestDelete: (id: string) => void;
}
