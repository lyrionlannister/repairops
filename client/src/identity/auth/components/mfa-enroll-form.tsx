import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@ui/button/button";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { OtpInput } from "@ui/inputs/otp-input";
import { useMfa } from "../hooks/use-mfa";
import { MfaRecoveryCodes } from "./mfa-recovery-codes";
import type { MfaEnrollFormProps } from "../props/mfa-enroll-form-props";
import type { MfaEnrollmentStart } from "../types/mfa";

// Enrolamiento TOTP: QR (qrcode.react, ya usado en recibos) + secreto para
// captura manual + confirmación con el primer código. Al confirmar se
// muestran los códigos de recuperación una sola vez.
export const MfaEnrollForm: React.FC<MfaEnrollFormProps> = ({ onDone, doneLabel }) => {
  const { loading, beginEnrollment, confirmEnrollment } = useMfa();
  const [enrollment, setEnrollment] = useState<MfaEnrollmentStart | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    beginEnrollment().then((result) => {
      if (!cancelled) setEnrollment(result);
    });
    return () => {
      cancelled = true;
    };
    // Solo al montar: pedirlo de nuevo reemplaza el secreto pendiente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConfirm = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFailed(false);
    const codes = await confirmEnrollment(code);
    if (codes) {
      // La sesión guardada deja de decir "debes enrolar".
      const stored = sessionStorage.getItem("user");
      if (stored) {
        try {
          const user = JSON.parse(stored);
          sessionStorage.setItem(
            "user",
            JSON.stringify({ ...user, mfaEnrolled: true, mfaEnrollmentRequired: false }),
          );
        } catch {
          // Sin perfil legible, el guard lo refresca desde /users/me.
        }
      }
      setRecoveryCodes(codes);
    } else {
      setFailed(true);
      setCode("");
    }
  };

  if (recoveryCodes) {
    return <MfaRecoveryCodes codes={recoveryCodes} onDone={onDone} doneLabel={doneLabel} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90">
          Activa la verificación en dos pasos
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Escanea el código QR con tu app autenticadora (Google Authenticator, Authy o similar) y
          escribe el código de 6 dígitos que te muestre.
        </p>
      </div>

      {enrollment ? (
        <>
          <div className="flex justify-center">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800">
              <QRCodeSVG value={enrollment.otpauthUri} size={192} />
            </div>
          </div>
          <div className="text-center">
            <p className="text-xs font-semibold uppercase text-gray-400">
              ¿No puedes escanear? Escribe esta clave
            </p>
            <p className="mt-1 break-all font-mono text-sm tracking-wider text-gray-800 dark:text-white/90">
              {enrollment.secret.replace(/(.{4})/g, "$1 ").trim()}
            </p>
          </div>
          <form onSubmit={handleConfirm} className="space-y-5">
            <Field group>
              <Label className="text-gray-500">Código de tu app</Label>
              <OtpInput value={code} onChange={setCode} disabled={loading} error={failed} autoFocus />
              {failed && (
                <p role="alert" className="mt-2 text-center text-sm text-error-500">
                  El código no es válido. Espera a que cambie e intenta de nuevo.
                </p>
              )}
            </Field>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={loading || code.length !== 6}
            >
              {loading ? "Activando..." : "Activar verificación en dos pasos"}
            </Button>
          </form>
        </>
      ) : (
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          {loading ? "Generando tu código QR..." : "No se pudo generar el código QR. Recarga la página."}
        </p>
      )}
    </div>
  );
};
