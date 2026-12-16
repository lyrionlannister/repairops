import type { FC } from "react";
import { ExternalLink, FileText, MapPin, Phone, Reply } from "lucide-react";
import { fillExamples, headerFileName } from "../utils/template-editor";
import type { TemplatePreviewProps } from "../props/template-preview-props";

const BUTTON_ICON = { QUICK_REPLY: Reply, URL: ExternalLink, PHONE_NUMBER: Phone, COPY_CODE: FileText };

export const TemplatePreview: FC<TemplatePreviewProps> = ({ form }) => {
  const isAuth = form.category === "AUTHENTICATION";
  const fileName = headerFileName(form.headerValue);
  return (
    <div className="rounded-2xl bg-[#e5ddd5] p-4 dark:bg-gray-900">
      <div className="max-w-sm rounded-lg bg-white p-3 text-sm text-gray-800 shadow-sm dark:bg-gray-800 dark:text-gray-100">
        {!isAuth && form.headerKind === "TEXT" && <p className="mb-1 font-semibold break-words">{fillExamples(form.headerText, form.examples)}</p>}
        {!isAuth && ["IMAGE", "VIDEO", "DOCUMENT"].includes(form.headerKind) && (
          <div className="mb-2 flex h-24 items-center justify-center rounded bg-gray-100 text-xs text-gray-500 dark:bg-gray-700 dark:text-gray-300">
            {fileName ?? "Archivo del encabezado"}
          </div>
        )}
        {!isAuth && form.headerKind === "LOCATION" && (
          <div className="mb-2 flex items-center gap-2 rounded bg-gray-100 p-3 text-xs text-gray-500 dark:bg-gray-700 dark:text-gray-300">
            <MapPin className="size-4" />
            {form.location.name || "Ubicación"}
          </div>
        )}
        <p className="break-words whitespace-pre-wrap">
          {isAuth ? "*123456* es tu código de verificación." : fillExamples(form.bodyText, form.examples) || "Escribe el cuerpo del mensaje"}
        </p>
        {isAuth && form.securityRecommendation && <p className="mt-1 text-xs">Por tu seguridad, no lo compartas.</p>}
        {!isAuth && form.footerText && <p className="mt-1 text-xs text-gray-400">{form.footerText}</p>}
        {isAuth && form.codeExpirationMinutes && <p className="mt-1 text-xs text-gray-400">Este código caduca en {form.codeExpirationMinutes} minutos.</p>}
      </div>
      <div className="mt-1 max-w-sm space-y-1">
        {(isAuth ? [{ type: "COPY_CODE" as const, text: form.otpButtonText || "Copiar código" }] : form.buttons).map((button, index) => {
          const Icon = BUTTON_ICON[button.type];
          return (
            <div key={index} className="flex items-center justify-center gap-2 rounded-lg bg-white py-2 text-sm text-sky-600 dark:bg-gray-800 dark:text-sky-400">
              <Icon className="size-4" />
              {button.type === "COPY_CODE" && !isAuth ? "Copiar código" : button.text || "Botón"}
            </div>
          );
        })}
      </div>
    </div>
  );
};
