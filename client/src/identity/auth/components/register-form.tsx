import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useRegister } from "../../../core/common/hooks/use-register";
import { Input } from "../../../core/common/components/ui/inputs/input";
import { Label } from "../../../core/common/components/ui/inputs/label";
import { Button } from "../../../core/common/components/ui/button/button";
import { EyeCloseIcon, EyeIcon } from "../../../core/common/icons";
import { INITIAL_REGISTER_FORM_DATA } from "../constants/auth.constants";
import { updateRegisterFormField } from "../helpers/auth-form.helpers";
import type { RegisterPayload } from "../../../core/common/types/register";
import { TurnstileWidget } from "./turnstile-widget";
import { TURNSTILE_SITE_KEY } from "../utils/turnstile";

export const RegisterForm: React.FC = () => {
  const { register, loading, error, clearError, clearSuccess } = useRegister();
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState<RegisterPayload>(INITIAL_REGISTER_FORM_DATA);
  // Captcha Turnstile (OWASP M7): token de un solo uso; tras un intento
  // fallido se remonta el widget (captchaKey) para pedir uno nuevo.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => updateRegisterFormField(prev, name, value));
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    clearError();
    clearSuccess();

    const result = await register({ ...formData, turnstileToken: captchaToken ?? undefined });
    if (!result) {
      setCaptchaToken(null);
      setCaptchaKey((key) => key + 1);
    }
    if (result) {
      // Auto-login ya hecho (ver useRegister), pero antes del onboarding de
      // planes el owner tiene que confirmar el correo que le mandamos (ver
      // AuthService.register / tenant.middleware.ts).
      navigate("/identity/verify-email", { replace: true });
    }
  };

  return (
    <div className="flex flex-col flex-1">
      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto">
        <div>
          <div className="mb-5 sm:mb-8">
            <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
              Crear una nueva cuenta
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Completa los siguientes datos para registrarte
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="space-y-6">
              <div>
                <Label className="text-gray-500">
                  Nombre <span className="text-error-500">*</span>
                </Label>
                <Input
                  placeholder="Tu nombre"
                  name="firstName"
                  value={formData.firstName}
                  onChange={handleChange}
                  disabled={loading}
                />
              </div>

              <div>
                <Label className="text-gray-500">
                  Apellido <span className="text-error-500">*</span>
                </Label>
                <Input
                  placeholder="Tu apellido"
                  name="lastName"
                  value={formData.lastName}
                  onChange={handleChange}
                  disabled={loading}
                />
              </div>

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
                    placeholder="Mínimo 12 caracteres"
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    disabled={loading}
                  />
                  <span
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute z-30 -translate-y-1/2 cursor-pointer right-4 top-1/2"
                  >
                    {showPassword ? (
                      <EyeIcon className="fill-gray-500 dark:fill-gray-400 size-5" />
                    ) : (
                      <EyeCloseIcon className="fill-gray-500 dark:fill-gray-400 size-5" />
                    )}
                  </span>
                </div>
              </div>

              {TURNSTILE_SITE_KEY && (
                <TurnstileWidget key={captchaKey} action="register" onTokenChange={setCaptchaToken} />
              )}
              {error && <p className="text-center text-sm text-error-500">{error}</p>}
              <div>
                <Button
                  type="submit"
                  disabled={loading || (Boolean(TURNSTILE_SITE_KEY) && !captchaToken)}
                  className="w-full"
                  variant="primary"
                >
                  {loading ? "Registrando..." : "Registrarse"}
                </Button>
              </div>
            </div>
          </form>

          <div className="mt-5">
            <p className="text-sm font-normal text-center text-gray-700 dark:text-gray-400 sm:text-start">
              ¿Ya tienes cuenta?{" "}
              <Link
                to="/identity/sign-in"
                className="text-brand-500 hover:text-brand-600 dark:text-brand-400"
              >
                Inicia sesión aquí
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
