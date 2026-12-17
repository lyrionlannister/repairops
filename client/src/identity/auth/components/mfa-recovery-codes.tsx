import { useState } from "react";
import { Button } from "@ui/button/button";
import type { MfaRecoveryCodesProps } from "../props/mfa-recovery-codes-props";

// Códigos de recuperación: se muestran una sola vez (en el servidor quedan
// solo los hashes). Copiar o descargar antes de seguir.
export const MfaRecoveryCodes: React.FC<MfaRecoveryCodesProps> = ({
  codes,
  onDone,
  doneLabel = "Ya guardé mis códigos",
}) => {
  const [copied, setCopied] = useState(false);

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const blob = new Blob(
      [
        "Códigos de recuperación de RepairOps\n",
        "Cada código sirve una sola vez si pierdes tu app autenticadora.\n\n",
        codes.join("\n"),
        "\n",
      ],
      { type: "text/plain" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "codigos-recuperacion-repairops.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90">
          Guarda tus códigos de recuperación
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Si pierdes tu teléfono, cada código te deja entrar una vez. No se vuelven a mostrar:
          guárdalos en un lugar seguro, fuera de este dispositivo.
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 font-mono text-sm text-gray-800 dark:border-gray-800 dark:bg-white/3 dark:text-white/90">
        {codes.map((code) => (
          <li key={code} className="text-center tracking-wider">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="button" variant="outline" className="flex-1" onClick={copyAll}>
          {copied ? "Copiados" : "Copiar códigos"}
        </Button>
        <Button type="button" variant="outline" className="flex-1" onClick={download}>
          Descargar
        </Button>
      </div>
      <Button type="button" variant="primary" className="w-full" onClick={onDone}>
        {doneLabel}
      </Button>
    </div>
  );
};
