import { PageShell } from "@common/components/page-shell/page-shell";
import { Alert } from "@ui/alert/alert";
import { PlanUsageCard } from "../components/plan-usage-card";
import { SubscriptionPlanCard } from "../components/subscription-plan-card";
import { ThreeDsVerification } from "../components/three-ds-verification";
import { WompiCardForm } from "../components/wompi-card-form";
import { WompiPaymentMethodCard } from "../components/wompi-payment-method-card";
import { WompiPendingPaymentCard } from "../components/wompi-pending-payment-card";
import { WompiRenewalCard } from "../components/wompi-renewal-card";
import { useSubscriptionPage } from "../hooks/use-subscription-page";

export const SubscriptionPage = () => {
  const page = useSubscriptionPage();

  if (page.loading) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        Cargando suscripción...
      </div>
    );
  }

  return (
    <PageShell title="Suscripción" description="Tu plan, tu método de pago y tus pagos pendientes.">
      <div className="flex flex-col gap-4 md:gap-6">
        {page.notice && <Alert {...page.notice} />}
        {page.error && <Alert variant="error" title="No se pudo completar" message={page.error} />}

        {page.summary ? (
          <>
            <SubscriptionPlanCard
              summary={page.summary}
              portalLoading={page.portalLoading}
              canManage={page.canManage}
              onOpenStripePortal={page.openStripePortal}
            />
            <PlanUsageCard summary={page.summary} />
          </>
        ) : (
          <Alert
            variant="warning"
            title="Sin suscripción"
            message="No encontramos la suscripción de tu taller."
          />
        )}

        {page.pending && <WompiPendingPaymentCard pending={page.pending} />}

        {page.isWompi && page.canManage && page.summary && (
          <WompiRenewalCard
            summary={page.summary}
            hasPendingPayment={page.pending !== null}
            confirmingCancel={page.renewal.confirmingCancel}
            working={page.renewal.working}
            onPay={page.renewal.payOverdue}
            onResume={page.renewal.resumeRenewal}
            onAskCancel={page.renewal.askCancel}
            onDismissCancel={page.renewal.dismissCancel}
            onCancel={page.renewal.cancelRenewal}
          />
        )}

        {page.attempt && (
          <ThreeDsVerification attempt={page.attempt} onClose={page.closeAttempt} />
        )}

        {page.isWompi && page.source && !page.showCardForm && !page.attempt && (
          <WompiPaymentMethodCard
            source={page.source}
            canManage={page.canManage}
            onEdit={page.startEditCard}
          />
        )}

        {page.showCardForm && (
          <WompiCardForm
            card={page.card}
            acceptance={page.acceptance}
            acceptedTerms={page.acceptedTerms}
            acceptedPersonalData={page.acceptedPersonalData}
            saving={page.saving}
            canCancel={page.source !== null}
            onChange={page.setCardField}
            onAcceptTerms={page.setAcceptedTerms}
            onAcceptPersonalData={page.setAcceptedPersonalData}
            onSubmit={page.registerCard}
            onCancel={page.cancelEditCard}
          />
        )}
      </div>
    </PageShell>
  );
};
