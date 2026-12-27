import type { FC } from "react";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { TextArea } from "@ui/textarea/textarea";

import { TemplateIdentityFields } from "./template-identity-fields";
import { TemplateHeaderFields } from "./template-header-fields";
import { TemplateParamExamples } from "./template-param-examples";
import { TemplateButtonsFields } from "./template-buttons-fields";
import { TemplateAuthFields } from "./template-auth-fields";
import { TemplatePreview } from "./template-preview";
import { TemplateEditorCard } from "./template-editor-card";
import type { TemplateEditorFormProps } from "../props/template-editor-form-props";

export const TemplateEditorForm: FC<TemplateEditorFormProps> = ({
  form,
  variables,
  isEdit,
  saving,
  uploading,
  setField,
  onUpload,
  onSubmit,
  onCancel,
}) => {
  const fields = { form, setField, disabled: saving };
  const isAuth = form.category === "AUTHENTICATION";

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-5">
        <TemplateEditorCard title="Identificación">
          <TemplateIdentityFields {...fields} locked={isEdit} />
        </TemplateEditorCard>
        {isAuth ? (
          <TemplateEditorCard title="Código de verificación">
            <TemplateAuthFields {...fields} />
          </TemplateEditorCard>
        ) : (
          <>
            <TemplateEditorCard title="Contenido">
              <div className="space-y-4">
                <TemplateHeaderFields {...fields} uploading={uploading} onUpload={onUpload} />
                <Field>
                  <Label>Cuerpo</Label>
                  <TextArea
                    rows={5}
                    value={form.bodyText}
                    onChange={(event) => setField("bodyText", event.target.value)}
                    disabled={saving}
                    required
                    hint="Hasta 1024 caracteres. Variables con nombre, ej. {{nombre}}"
                  />
                </Field>
                <TemplateParamExamples {...fields} variables={variables} />
                <Field>
                  <Label>Pie (opcional)</Label>
                  <Input value={form.footerText} onChange={(event) => setField("footerText", event.target.value)} disabled={saving} hint="Hasta 60 caracteres, sin variables" />
                </Field>
              </div>
            </TemplateEditorCard>
            <TemplateEditorCard title="Botones (opcional)">
              <TemplateButtonsFields {...fields} />
            </TemplateEditorCard>
          </>
        )}
      </div>
      <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <TemplateEditorCard title="Vista previa">
          <TemplatePreview form={form} />
        </TemplateEditorCard>
        <p className="text-xs text-gray-400">
          {isEdit ? "Al guardar, Meta vuelve a revisar la plantilla." : "Al guardar se envía a Meta para su revisión."}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving} className="w-full sm:w-auto">
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={saving || uploading} className="w-full sm:w-auto">
            {saving ? "Enviando a Meta..." : "Guardar"}
          </Button>
        </div>
      </div>
    </form>
  );
};
