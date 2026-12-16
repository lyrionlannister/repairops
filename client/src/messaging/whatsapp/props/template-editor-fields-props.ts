import type { TemplateEditorField, TemplateEditorForm } from "../types/template-editor";

export interface TemplateEditorFieldsProps {
  form: TemplateEditorForm;
  setField: TemplateEditorField;
  disabled: boolean;
}

export interface TemplateIdentityFieldsProps extends TemplateEditorFieldsProps {
  locked: boolean;
}

export interface TemplateHeaderFieldsProps extends TemplateEditorFieldsProps {
  uploading: boolean;
  onUpload: (file: File) => void;
}

export interface TemplateParamExamplesProps extends TemplateEditorFieldsProps {
  variables: string[];
}
