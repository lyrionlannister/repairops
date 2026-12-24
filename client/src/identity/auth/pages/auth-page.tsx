import { useState, useEffect } from "react";
import { useNavigate } from "react-router";

import { AuthForm } from "../components/auth-form";
import { AuthLayout } from "../components/auth-layout";
import { PageMeta } from "../../../core/common/pages/page-meta";
import { Loader } from "@/core/common/components/ui/loader/loader";

export const AuthPage: React.FC = () => {
  // Se decide en el primer render: sin sesión el formulario sale de inmediato, sin pasar
  // por un frame de spinner.
  const [loading] = useState(() => Boolean(sessionStorage.getItem("user")));
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) navigate("/messaging/whatsapp", { replace: true });
  }, [loading, navigate]);

  return (
    <>
      <PageMeta title="Iniciar sesión" description="Inicia sesión en tu cuenta" />
      {loading ? (
        <div className="flex items-center justify-center w-full h-dvh">
          <Loader />
        </div>
      ) : (
        <AuthLayout>
          <AuthForm />
        </AuthLayout>
      )}
    </>
  );
};
