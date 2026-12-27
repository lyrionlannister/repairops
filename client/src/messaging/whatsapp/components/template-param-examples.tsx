import type { FC } from "react";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import type { TemplateParamExamplesProps } from "../props/template-editor-fields-props";

export const TemplateParamExamples: FC<TemplateParamExamplesProps> = ({ form, setField, disabled, variables }) => {
  if (variables.length === 0) return null;
  return (
    <Field group className="space-y-2">
      <Label>Ejemplos de las variables</Label>
      <p className="text-xs text-gray-400">Meta los usa para revisar la plantilla. Al enviar se reemplazan por los datos reales.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {variables.map((name) => (
          <Input
            key={name}
            placeholder={name}
            ariaLabel={`Ejemplo de ${name}`}
            value={form.examples[name] ?? ""}
            onChange={(event) => setField("examples", { ...form.examples, [name]: event.target.value })}
            disabled={disabled}
            hint={`{{${name}}}`}
            required
          />
        ))}
      </div>
    </Field>
  );
};
