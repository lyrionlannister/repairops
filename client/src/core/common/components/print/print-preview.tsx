import type { FC } from "react";
import { PdfPreview } from "../pdf-preview/pdf-preview";
import { TICKET_SIZES } from "../../utils/ticket-format";
import type { PrintPreviewProps } from "../../props/print-preview-props";

// Ticket térmico (lo dibuja el navegador) o PDF carta (lo genera la API), según el formato elegido.
export const PrintPreview: FC<PrintPreviewProps> = ({
  isThermal,
  pageWidthMm,
  pdf,
  pdfTitle,
  pdfFilename,
  children,
}) => (
  <>
    {/*
      Solo .print-area queda visible al imprimir. El @page va fuera de @media print:
      anidado, Chrome lo ignora y el diálogo cae al tamaño de papel por defecto del
      controlador, que parte el ticket en dos hojas o alimenta blanco de más.
      Con alto automático la página mide lo que mide el ticket, no el rollo completo.
    */}
    <style>{`
      ${isThermal ? `@page { size: ${TICKET_SIZES[pageWidthMm].printWidthMm}mm auto; margin: 0; }` : ""}
      @media print {
        html, body { height: auto !important; overflow: visible !important; }
        body * { visibility: hidden; }
        .print-area, .print-area * { visibility: visible; }
        .print-area {
          position: absolute;
          left: 0;
          top: 0;
          break-inside: avoid;
          page-break-inside: avoid;
        }
      }
    `}</style>

    {isThermal ? (
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto rounded-2xl border border-gray-200 bg-gray-100 p-4 md:p-8 dark:border-gray-700 dark:bg-gray-900 print:border-0 print:bg-white print:p-0">
        <div className="print-area bg-white shadow">{children}</div>
      </div>
    ) : (
      <PdfPreview
        url={pdf.url}
        loading={pdf.loading}
        error={pdf.error}
        title={pdfTitle}
        onDownload={() => pdf.download(pdfFilename)}
        onOpen={pdf.openInTab}
      />
    )}
  </>
);
