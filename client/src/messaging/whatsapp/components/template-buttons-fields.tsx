import type { FC } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Select } from "@ui/select/select";
import { BUTTON_KIND_OPTIONS, EMPTY_BUTTON, MAX_TEMPLATE_BUTTONS, namedParams } from "../utils/template-editor";
import type { TemplateButtonForm, TemplateButtonKind } from "../types/template-editor";
import type { TemplateEditorFieldsProps } from "../props/template-editor-fields-props";

export const TemplateButtonsFields: FC<TemplateEditorFieldsProps> = ({ form, setField, disabled }) => {
  const update = (index: number, patch: Partial<TemplateButtonForm>) =>
    setField("buttons", form.buttons.map((button, i) => (i === index ? { ...button, ...patch } : button)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-700 dark:text-gray-400">Botones</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || form.buttons.length >= MAX_TEMPLATE_BUTTONS}
          onClick={() => setField("buttons", [...form.buttons, EMPTY_BUTTON])}
        >
          <Plus className="mr-1 size-4" />
          Agregar
        </Button>
      </div>
      {form.buttons.map((button, index) => (
        <div key={index} className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Select
                value={button.type}
                onChange={(value) => update(index, { type: value as TemplateButtonKind })}
                options={BUTTON_KIND_OPTIONS}
                label={`Tipo del botón ${index + 1}`}
                disabled={disabled}
              />
            </div>
            <button
              type="button"
              onClick={() => setField("buttons", form.buttons.filter((_, i) => i !== index))}
              className="flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:text-error-500"
              aria-label={`Quitar botón ${index + 1}`}
              disabled={disabled}
            >
              <Trash2 className="size-4" />
            </button>
          </div>
          {button.type !== "COPY_CODE" && (
            <Input placeholder="Texto del botón" ariaLabel={`Texto del botón ${index + 1}`} value={button.text} onChange={(e) => update(index, { text: e.target.value })} disabled={disabled} required hint="Hasta 25 caracteres" />
          )}
          {button.type === "URL" && (
            <>
              <Input
                placeholder="https://..." ariaLabel={`URL del botón ${index + 1}`}
                value={button.url}
                onChange={(e) => update(index, { url: e.target.value })}
                disabled={disabled}
                required
                hint={`Puede terminar en {{1}}; al enviar se completa con la variable boton_${index + 1}`}
              />
              {namedParams(button.url).length > 0 && (
                <Input placeholder="URL de ejemplo completa" ariaLabel={`URL de ejemplo completa ${index + 1}`} value={button.urlExample} onChange={(e) => update(index, { urlExample: e.target.value })} disabled={disabled} required />
              )}
            </>
          )}
          {button.type === "PHONE_NUMBER" && (
            <Input placeholder="+5215512345678" ariaLabel={`Teléfono del botón ${index + 1}`} value={button.phoneNumber} onChange={(e) => update(index, { phoneNumber: e.target.value })} disabled={disabled} required />
          )}
          {button.type === "COPY_CODE" && (
            <Input
              placeholder="Código de ejemplo" ariaLabel={`Código de ejemplo ${index + 1}`}
              value={button.code}
              onChange={(e) => update(index, { code: e.target.value })}
              disabled={disabled}
              required
              hint={`Hasta 15 caracteres; al enviar se usa la variable boton_${index + 1}`}
            />
          )}
        </div>
      ))}
    </div>
  );
};
