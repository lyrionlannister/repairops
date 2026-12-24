import type { TemplateEditorField, TemplateEditorForm } from "../types/template-editor";

export interface TemplateEditorFormProps {
  form: TemplateEditorForm;
  variables: string[];
  isEdit: boolean;
  saving: boolean;
  uploading: boolean;
  setField: TemplateEditorField;
  onUpload: (file: File) => void;
  onSubmit: (event: React.SubmitEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}
