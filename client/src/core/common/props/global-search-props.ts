import type { SearchGroup } from "../../../config/app/search/types/search-source";

export interface GlobalSearchDialogProps {
  onClose: () => void;
}

export interface GlobalSearchGroupProps {
  group: SearchGroup;
  onNavigate: () => void;
}
