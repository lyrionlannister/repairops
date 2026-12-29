import { PageShell } from "@common/components/page-shell/page-shell";

import { useWhatsappPage } from "../hooks/use-whatsapp-page";
import { WhatsappTemplatesSection } from "../components/whatsapp-templates-section";
import { TemplateUsageSection } from "../components/template-usage-section";
import { ConnectAccountModal } from "../components/connect-account-modal";
import { AccountStatusCard } from "../components/account-status-card";
import { WhatsappPackagesSection } from "../../../app_platform/billing/components/whatsapp-packages-section";
import { BillingNotice } from "../../../app_platform/billing/components/billing-notice";
import { FiscalProfileModal } from "../../../app_platform/billing/components/fiscal-profile-modal";
import { fiscalCountryOf } from "../../../app_platform/billing/utils/fiscal-profile";

export const WhatsappPage = () => {
  const page = useWhatsappPage();

  return (
    <PageShell
      title="WhatsApp"
      description="Tu cuenta de WhatsApp Business, sus plantillas y los envíos automáticos."
    >
      <AccountStatusCard
        account={page.account}
        loading={page.accountLoading}
        canConnect={page.canConnect}
        onConnect={page.openConnect}
      />

      {page.whatsappPackages.visible && (
        <>
          <BillingNotice
            progress={page.whatsappPackages.billing.progress}
            checkoutUrl={page.whatsappPackages.billing.checkoutUrl}
            unavailable={page.whatsappPackages.billing.unavailable}
          />
          <FiscalProfileModal
            isOpen={page.whatsappPackages.billing.needsProfile}
            country={fiscalCountryOf(page.whatsappPackages.packages[0]?.currency ?? "COP")}
            onClose={page.whatsappPackages.billing.closeProfile}
          />
          <WhatsappPackagesSection
            packages={page.whatsappPackages.packages}
            loading={page.whatsappPackages.loading}
            buyingSize={page.whatsappPackages.buyingSize}
            canManage={page.whatsappPackages.canManage}
            onBuy={page.whatsappPackages.buyPackage}
            onOpenSubscription={page.whatsappPackages.openSubscription}
          />
        </>
      )}

      <ConnectAccountModal
        isOpen={page.isConnectOpen}
        onClose={page.closeConnect}
        form={page.connectForm}
        onFormChange={page.setConnectForm}
        connecting={page.connecting}
        onSubmit={page.submitConnect}
      />

      {/* key: al conectar la cuenta propia cambia el origen de las plantillas y hay que recargarlas. */}
      <WhatsappTemplatesSection
        key={page.ownAccount ? "own" : "platform"}
        scope="tenant"
        title="Plantillas"
        description={
          page.ownAccount
            ? "Plantillas de tu cuenta de WhatsApp Business. Meta revisa cada cambio antes de aprobarla."
            : "Plantillas de la cuenta de la plataforma que puedes usar en tus envíos."
        }
        readOnlyNotice={
          page.canConnect
            ? "Para crear o editar plantillas propias conecta tu cuenta de WhatsApp Business."
            : undefined
        }
      />

      <TemplateUsageSection
        key={page.ownAccount ? "own-usage" : "platform-usage"}
        ownAccount={page.ownAccount}
      />
    </PageShell>
  );
};
