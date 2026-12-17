import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLogin } from "../../../core/common/hooks/use-login";
import { Input } from "../../../core/common/components/ui/inputs/input";
import { Label } from "../../../core/common/components/ui/inputs/label";
import { Button } from "../../../core/common/components/ui/button/button";
import { OtpInput } from "../../../core/common/components/ui/inputs/otp-input";
import { EyeCloseIcon, EyeIcon } from "../../../core/common/icons";
import { AUTH_REDIRECT_DELAY_MS, INITIAL_AUTH_FORM_DATA } from "../constants/auth.constants";
import { updateAuthFormField } from "../helpers/auth-form.helpers";
import type { LoginPayload } from "../../../core/common/types/login";
import { TurnstileWidget } from "./turnstile-widget";
import { TURNSTILE_SITE_KEY } from "../utils/turnstile";

export const AuthForm: React.FC = () => {
  const { login, verifyMfa, loading, error, clearError, clearSuccess } = useLogin();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState<LoginPayload>(INITIAL_AUTH_FORM_DATA);
  // Segundo paso MFA: token intermedio del primer paso + código.
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  // Captcha Turnstile (OWASP M7): token de un solo uso; tras un intento
  // fallido se remonta el widget (captchaKey) para pedir uno nuevo.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => updateAuthFormField(prev, name, value));
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    clearError();
    clearSuccess();

    const result = await login({ ...formData, turnstileToken: captchaToken ?? undefined });
    if (!result) {
      setCaptchaToken(null);
      setCaptchaKey((key) => key + 1);
    }
    if (result && "mfaRequired" in result) {
      setChallengeToken(result.challengeToken);
      setMfaCode("");
      return;
    }
    if (result) {
      goAfterLogin(result.user);
    }
  };

  // Correo sin verificar primero (gate más temprano, ver
  // tenant.middleware.ts); después enrolar MFA si es obligatorio; recién
  // después el onboarding sin terminar (sin plan o Checkout sin completar)
  // vuelve a elegir/reanudar plan, nunca al home.
  const goAfterLogin = (user: {
    emailVerifiedAt: string | null;
    mfaEnrollmentRequired: boolean;
    subscriptionStatus: string;
  }) => {
    const target = !user.emailVerifiedAt
      ? "/identity/verify-email"
      : user.mfaEnrollmentRequired
        ? "/identity/mfa-enroll"
        : user.subscriptionStatus === "incomplete"
          ? "/identity/onboarding"
          : "/";
    setTimeout(() => {
      navigate(target, { replace: true });
    }, AUTH_REDIRECT_DELAY_MS);
  };

  const handleMfaSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!challengeToken) return;
    clearError();
    const result = await verifyMfa(challengeToken, mfaCode.trim());
    if (result) {
      goAfterLogin(result.user);
    } else {
      setMfaCode("");
    }
  };

  if (challengeToken) {
    return (
      <div className="flex flex-col flex-1">
        <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto">
          <div className="mb-5 sm:mb-8">
            <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
              Verificación en dos pasos
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {useRecoveryCode
                ? "Escribe uno de tus códigos de recuperación."
                : "Escribe el código de 6 dígitos de tu app autenticadora."}
            </p>
          </div>
          <form onSubmit={handleMfaSubmit}>
            <div className="space-y-6">
              {useRecoveryCode ? (
                <div>
                  <Label className="text-gray-500">Código de recuperación</Label>
                  <Input
                    type="text"
                    placeholder="ABCDE-FGHJK"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    disabled={loading}
                  />
                </div>
              ) : (
                <OtpInput
                  value={mfaCode}
                  onChange={setMfaCode}
                  disabled={loading}
                  error={Boolean(error)}
                  autoFocus
                />
              )}
              {error && <p className="text-center text-sm text-error-500">{error}</p>}
              <Button
                type="submit"
                disabled={loading || mfaCode.trim().length < 6}
                className="w-full"
                variant="primary"
              >
                {loading ? "Verificando..." : "Verificar e ingresar"}
              </Button>
              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  className="text-brand-500 hover:text-brand-600 dark:text-brand-400"
                  onClick={() => {
                    setUseRecoveryCode(!useRecoveryCode);
                    setMfaCode("");
                    clearError();
                  }}
                >
                  {useRecoveryCode ? "Usar código de mi app" : "Usar un código de recuperación"}
                </button>
                <button
                  type="button"
                  className="text-gray-500 hover:text-gray-700 dark:text-gray-400"
                  onClick={() => {
                    setChallengeToken(null);
                    setMfaCode("");
                    clearError();
                  }}
                >
                  Volver
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1">
      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto">
        <div>
          <div className="mb-5 sm:mb-8">
            <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
              Ingresa a tu cuenta
            </h1>
          </div>

          <div>
            <form onSubmit={handleSubmit}>
              <div className="space-y-6">
                <div>
                  <Label className="text-gray-500">
                    Email <span className="text-error-500">*</span>
                  </Label>
                  <Input
                    type="email"
                    placeholder="tu@email.com"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
                <div>
                  <Label className="text-gray-500">
                    Contraseña <span className="text-error-500">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      placeholder="Ingresa tu contraseña"
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      className="absolute z-30 -translate-y-1/2 cursor-pointer right-4 top-1/2"
                    >
                      {showPassword ? (
                        <EyeIcon className="fill-gray-500 dark:fill-gray-400 size-5" />
                      ) : (
                        <EyeCloseIcon className="fill-gray-500 dark:fill-gray-400 size-5" />
                      )}
                    </button>
                  </div>
                  <div className="mt-2 text-right">
                    <Link
                      to="/identity/forgot-password"
                      className="text-sm text-brand-500 hover:text-brand-600 dark:text-brand-400"
                    >
                      ¿Olvidaste tu contraseña?
                    </Link>
                  </div>
                </div>
                {TURNSTILE_SITE_KEY && (
                  <TurnstileWidget key={captchaKey} action="login" onTokenChange={setCaptchaToken} />
                )}
                {error && <p className="text-center text-sm text-error-500">{error}</p>}
                <div>
                  <Button
                    type="submit"
                    disabled={loading || (Boolean(TURNSTILE_SITE_KEY) && !captchaToken)}
                    className="w-full"
                    variant="primary"
                  >
                    {loading ? "Iniciando sesión..." : "Iniciar Sesión"}
                  </Button>
                </div>
              </div>
            </form>
          </div>

          <div className="mt-5">
            <p className="text-sm font-normal text-center text-gray-700 dark:text-gray-400 sm:text-start">
              ¿No tienes cuenta?{" "}
              <Link
                to="/identity/sign-up"
                className="text-brand-500 hover:text-brand-600 dark:text-brand-400"
              >
                Regístrate aquí
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
