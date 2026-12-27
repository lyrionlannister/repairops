import type { FC } from "react";
import { CheckboxField } from "@ui/checkbox/checkbox-field";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import type { TemplateEditorFieldsProps } from "../props/template-editor-fields-props";

export const TemplateAuthFields: FC<TemplateEditorFieldsProps> = ({ form, setField, disabled }) => (
  <div className="space-y-4">
    <p className="text-sm text-gray-500 dark:text-gray-400">
      Meta arma el texto de las plantillas de autenticación. Al enviar, el código va en la variable <code>codigo</code>.
    </p>
    <CheckboxField
      checked={form.securityRecommendation}
      onChange={(value) => setField("securityRecommendation", value)}
      label="Agregar el aviso de no compartir el código"
      disabled={disabled}
    />
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field>
        <Label>Vigencia del código (minutos)</Label>
        <Input type="number" min="1" max="90" value={form.codeExpirationMinutes} onChange={(e) => setField("codeExpirationMinutes", e.target.value)} disabled={disabled} hint="De 1 a 90; vacío para no mostrarla" />
      </Field>
      <Field>
        <Label>Texto del botón</Label>
        <Input value={form.otpButtonText} onChange={(e) => setField("otpButtonText", e.target.value)} disabled={disabled} hint="Hasta 25 caracteres" />
      </Field>
    </div>
  </div>
);
