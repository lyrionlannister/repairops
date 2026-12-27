import type { MfaSettingsMode } from "../types/mfa";
import { useEffect, useState } from "react";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { useMfa } from "../hooks/use-mfa";
import { MfaEnrollForm } from "./mfa-enroll-form";
import { MfaRecoveryCodes } from "./mfa-recovery-codes";

// Gestión del segundo factor desde el perfil: estado, enrolar (opcional
// para quien no es privilegiado), desactivar y regenerar códigos de
// recuperación, ambos con contraseña + código vigente.
export const MfaSettingsCard: React.FC = () => {
  const { status, loading, fetchStatus, disable, regenerateRecoveryCodes } = useMfa();
  const [mode, setMode] = useState<MfaSettingsMode>("idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const resetForm = () => {
    setPassword("");
    setCode("");
    setFailed(false);
  };

  const handlePasswordCode = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFailed(false);
    if (mode === "disable") {
      if (await disable(password, code)) {
        resetForm();
        setMode("idle");
      } else {
        setFailed(true);
        setCode("");
      }
    } else if (mode === "regenerate") {
      const codes = await regenerateRecoveryCodes(password, code);
      if (codes) {
        resetForm();
        setRecoveryCodes(codes);
        setMode("codes");
      } else {
        setFailed(true);
        setCode("");
      }
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3">
      <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
        Verificación en dos pasos
      </h2>

      {mode === "enroll" ? (
        <div className="mt-5 max-w-md">
          <MfaEnrollForm
            onDone={() => {
              setMode("idle");
              fetchStatus();
            }}
            doneLabel="Listo"
          />
        </div>
      ) : mode === "codes" && recoveryCodes ? (
        <div className="mt-5 max-w-md">
          <MfaRecoveryCodes
            codes={recoveryCodes}
            onDone={() => {
              setRecoveryCodes(null);
              setMode("idle");
            }}
            doneLabel="Listo"
          />
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            {!status
              ? "Consultando el estado..."
              : status.enrolled
                ? `Activada. Te quedan ${status.recoveryCodesRemaining} códigos de recuperación sin usar.`
                : status.required
                  ? "Tu cuenta debe tenerla activada para seguir usando RepairOps."
                  : "Protege tu cuenta con un código de tu app autenticadora además de tu contraseña."}
          </p>

          {(mode === "disable" || mode === "regenerate") && (
            <form onSubmit={handlePasswordCode} className="mt-5 max-w-md space-y-5">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {mode === "disable"
                  ? "Confirma tu contraseña y un código vigente para desactivarla."
                  : "Confirma tu contraseña y un código vigente. Los códigos anteriores dejarán de servir."}
              </p>
              <Field>
                <Label className="text-gray-500">Contraseña</Label>
                <Input
                  type="password"
                  placeholder="Tu contraseña actual"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                />
              </Field>
              <Field>
                <Label className="text-gray-500">Código de tu app o de recuperación</Label>
                <Input
                  type="text"
                  placeholder="123456 o ABCDE-FGHJK"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={loading}
                />
                {failed && (
                  <p role="alert" className="mt-2 text-center text-sm text-error-500">
                    No se pudo completar. Revisa tu contraseña y el código.
                  </p>
                )}
              </Field>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  type="submit"
                  variant="primary"
                  className="flex-1"
                  disabled={loading || !password || code.trim().length < 6}
                >
                  {loading
                    ? "Procesando..."
                    : mode === "disable"
                      ? "Desactivar"
                      : "Regenerar códigos"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    resetForm();
                    setMode("idle");
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          )}

          {mode === "idle" && status && (
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              {!status.enrolled && (
                <Button type="button" variant="primary" onClick={() => setMode("enroll")}>
                  Activar verificación en dos pasos
                </Button>
              )}
              {status.enrolled && (
                <>
                  <Button type="button" variant="outline" onClick={() => setMode("regenerate")}>
                    Regenerar códigos de recuperación
                  </Button>
                  {status.canDisable ? (
                    <Button type="button" variant="outline" onClick={() => setMode("disable")}>
                      Desactivar
                    </Button>
                  ) : (
                    <p className="self-center text-sm text-gray-500 dark:text-gray-400">
                      Tu cuenta debe mantenerla activada.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
