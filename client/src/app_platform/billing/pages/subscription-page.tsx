import { PageShell } from "@common/components/page-shell/page-shell";
import { Alert } from "@ui/alert/alert";
import { Button } from "@ui/button/button";
import { BillingNotice } from "../components/billing-notice";
import { ExtrasSection } from "../components/extras-section";
import { FiscalProfileModal } from "../components/fiscal-profile-modal";
import { PaymentMethodSection } from "../components/payment-method-section";
import { PendingPaymentCard } from "../components/pending-payment-card";
import { PlanUsageCard } from "../components/plan-usage-card";
import { RenewalCard } from "../components/renewal-card";
import { SubscriptionPlanCard } from "../components/subscription-plan-card";
import { useSubscriptionPage } from "../hooks/use-subscription-page";
import { useToggle } from "../hooks/use-toggle";

export const SubscriptionPage = () => {
  const page = useSubscriptionPage();
  const profile = useToggle();
  const { billing, summary } = page;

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
        <BillingNotice
          progress={billing.progress}
          checkoutUrl={null}
          message={billing.message}
          unavailable={billing.unavailable}
        />

        {summary ? (
          <>
            <SubscriptionPlanCard summary={summary} />
            <PlanUsageCard summary={summary} />
          </>
        ) : (
          <Alert
            variant="warning"
            title="Sin suscripción"
            message="No encontramos la suscripción de tu taller."
          />
        )}

        {summary?.pendingCharges.map((charge) => (
          <PendingPaymentCard key={charge.chargeId} charge={charge} />
        ))}

        {summary && page.billable && page.canManage && (
          <>
            <RenewalCard
              summary={summary}
              paymentUrl={
                summary.pendingCharges.find((charge) => charge.kind === "subscription")
                  ?.checkoutUrl ?? null
              }
              confirmingCancel={page.renewal.confirmingCancel}
              working={page.renewal.working}
              onPay={page.renewal.payOverdue}
              onResume={page.renewal.resumeRenewal}
              onAskCancel={page.renewal.askCancel}
              onDismissCancel={page.renewal.dismissCancel}
              onCancel={page.renewal.cancelRenewal}
            />
            <Button
              variant="outline"
              className="min-h-11 w-full md:w-auto md:self-start"
              onClick={profile.open}
            >
              Datos de facturación
            </Button>
          </>
        )}

        {summary && page.billable && (
          <>
            <PaymentMethodSection canManage={page.canManage} report={billing.report} />
            <ExtrasSection billing={billing} canManage={page.canManage} />
            <FiscalProfileModal
              isOpen={profile.isOpen || billing.needsProfile}
              country={summary.country}
              onClose={() => {
                profile.close();
                billing.closeProfile();
              }}
            />
          </>
        )}
      </div>
    </PageShell>
  );
};
