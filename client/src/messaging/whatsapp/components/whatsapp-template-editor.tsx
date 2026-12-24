import type { FC } from "react";
import { PageShell } from "@common/components/page-shell/page-shell";
import { TemplateEditorForm } from "./template-editor-form";
import { useTemplateEditorPage } from "../hooks/use-template-editor-page";
import type { WhatsappTemplateEditorProps } from "../props/whatsapp-template-editor-props";

export const WhatsappTemplateEditor: FC<WhatsappTemplateEditorProps> = ({ scope }) => {
  const editor = useTemplateEditorPage(scope);

  return (
    <PageShell
      title={editor.isEdit ? "Editar plantilla de WhatsApp" : "Nueva plantilla de WhatsApp"}
      description={
        scope === "platform"
          ? "Plantilla de la cuenta de la plataforma: la pueden usar todos los talleres sin cuenta propia."
          : "Plantilla de tu cuenta de WhatsApp Business."
      }
    >
      {editor.loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : (
        <TemplateEditorForm
          form={editor.form}
          variables={editor.variables}
          isEdit={editor.isEdit}
          saving={editor.saving}
          uploading={editor.uploading}
          setField={editor.setField}
          onUpload={editor.uploadHeader}
          onSubmit={editor.submit}
          onCancel={editor.cancel}
        />
      )}
    </PageShell>
  );
};
