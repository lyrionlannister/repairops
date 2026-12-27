import type { FC } from "react";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { Select } from "@ui/select/select";
import { CATEGORY_OPTIONS } from "../utils/format";
import type { WhatsappTemplateCategory } from "../types/whatsapp-template";
import type { TemplateIdentityFieldsProps } from "../props/template-editor-fields-props";

export const TemplateIdentityFields: FC<TemplateIdentityFieldsProps> = ({ form, setField, disabled, locked }) => (
  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
    <Field>
      <Label>Clave interna</Label>
      <Input
        value={form.key}
        onChange={(event) => setField("key", event.target.value)}
        disabled={disabled || locked}
        required
        hint="Minúsculas, números y guion bajo. Ej. aviso_listo"
      />
    </Field>
    <Field>
      <Label>Nombre en Meta</Label>
      <Input
        value={form.metaName}
        onChange={(event) => setField("metaName", event.target.value)}
        disabled={disabled || locked}
        required
        hint="Meta identifica la plantilla por nombre e idioma; no se puede cambiar después"
      />
    </Field>
    <Field>
      <Label>Categoría</Label>
      <Select
        value={form.category}
        onChange={(value) => setField("category", value as WhatsappTemplateCategory)}
        options={CATEGORY_OPTIONS}
        disabled={disabled || locked}
      />
    </Field>
    <Field>
      <Label>Idioma</Label>
      <Input
        value={form.language}
        onChange={(event) => setField("language", event.target.value)}
        disabled={disabled || locked}
        required
        hint="Código de Meta, ej. es_MX, es, en_US"
      />
    </Field>
  </div>
);
