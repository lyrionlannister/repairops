import type { FC } from "react";
import { Upload } from "lucide-react";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { Select } from "@ui/select/select";
import { HEADER_ACCEPT, HEADER_KIND_OPTIONS, headerFileName } from "../utils/template-editor";
import type { TemplateHeaderKind } from "../types/template-editor";
import type { TemplateHeaderFieldsProps } from "../props/template-editor-fields-props";

export const TemplateHeaderFields: FC<TemplateHeaderFieldsProps> = ({ form, setField, disabled, uploading, onUpload }) => {
  const accept = HEADER_ACCEPT[form.headerKind];
  const fileName = headerFileName(form.headerValue);
  const setLocation = (field: keyof typeof form.location, value: string) =>
    setField("location", { ...form.location, [field]: value });

  return (
    <div className="space-y-3">
      <Field>
        <Label>Encabezado</Label>
        <Select
          value={form.headerKind}
          onChange={(value) => {
            setField("headerKind", value as TemplateHeaderKind);
            setField("headerHandle", "");
            setField("headerValue", null);
          }}
          options={HEADER_KIND_OPTIONS}
          disabled={disabled}
        />
      </Field>
      {form.headerKind === "TEXT" && (
        <Input
          ariaLabel="Texto del encabezado" value={form.headerText}
          onChange={(event) => setField("headerText", event.target.value)}
          disabled={disabled}
          hint="Hasta 60 caracteres y una variable, ej. {{nombre}}"
        />
      )}
      {accept && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
          <Upload className="size-4 shrink-0" />
          <span className="min-w-0 truncate">
            {uploading ? "Subiendo a Meta..." : (fileName ?? "Elige el archivo (hasta 16 MB). Se usa como ejemplo y en cada envío.")}
          </span>
          <input
            type="file"
            accept={accept}
            className="sr-only"
            disabled={disabled || uploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUpload(file);
              event.target.value = "";
            }}
          />
        </label>
      )}
      {form.headerKind === "LOCATION" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Input type="number" step="any" ariaLabel="Latitud" placeholder="Latitud" value={form.location.latitude} onChange={(e) => setLocation("latitude", e.target.value)} disabled={disabled} required />
          <Input type="number" step="any" ariaLabel="Longitud" placeholder="Longitud" value={form.location.longitude} onChange={(e) => setLocation("longitude", e.target.value)} disabled={disabled} required />
          <Input ariaLabel="Nombre del lugar (opcional)" placeholder="Nombre del lugar (opcional)" value={form.location.name} onChange={(e) => setLocation("name", e.target.value)} disabled={disabled} />
          <Input ariaLabel="Dirección (opcional)" placeholder="Dirección (opcional)" value={form.location.address} onChange={(e) => setLocation("address", e.target.value)} disabled={disabled} />
        </div>
      )}
    </div>
  );
};
