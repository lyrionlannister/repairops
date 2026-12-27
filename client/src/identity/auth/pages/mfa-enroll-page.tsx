import { useNavigate } from "react-router";
import { AuthLayout } from "../components/auth-layout";
import { MfaEnrollForm } from "../components/mfa-enroll-form";
import { PageMeta } from "../../../core/common/pages/page-meta";

// Enrolamiento obligatorio (owner/platform-admin con la bandera activa):
// el login, la verificación de correo y el gate de la API mandan aquí antes
// de entrar. Al terminar sigue el flujo normal (onboarding si aún no hay
// plan, o el inicio).
export const MfaEnrollPage: React.FC = () => {
  const navigate = useNavigate();

  const handleDone = () => {
    let target = "/";
    try {
      const user = JSON.parse(sessionStorage.getItem("user") ?? "null");
      if (user?.subscriptionStatus === "incomplete") target = "/identity/onboarding";
    } catch {
      // Sin perfil legible, el guard de la app decide.
    }
    navigate(target, { replace: true });
  };

  return (
    <>
      <PageMeta
        title="Verificación en dos pasos"
        description="Activa la verificación en dos pasos de tu cuenta"
      />
      <AuthLayout>
        <div className="flex flex-col flex-1">
          <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto py-8">
            <h1 className="sr-only">Verificación en dos pasos</h1>
            <MfaEnrollForm onDone={handleDone} doneLabel="Continuar" />
          </div>
        </div>
      </AuthLayout>
    </>
  );
};
