import { PageShell } from "@common/components/page-shell/page-shell";

import { PlatformAccountForm } from "../components/platform-account-form";
import { useWhatsappPlatformAccount } from "../hooks/use-whatsapp-platform-account";

export const WhatsappPlatformPage = () => {
  const account = useWhatsappPlatformAccount();

  return (
    <PageShell
      title="WhatsApp de la plataforma"
      description="La cuenta de Meta que usan los talleres sin cuenta propia."
    >
      {account.loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : (
        <PlatformAccountForm
          account={account.account}
          form={account.form}
          onFormChange={account.setForm}
          saving={account.saving}
          error={account.error}
          saved={account.saved}
          onSubmit={account.save}
        />
      )}
    </PageShell>
  );
};
