import { Link } from "react-router";
import { Loader } from "@ui/loader/loader";
import { PageMeta } from "../../../core/common/pages/page-meta";
import { BrandMark } from "../../../core/common/components/brand-mark";
import { useOnboardingPlans } from "../hooks/use-onboarding-plans";
import { planPageText } from "../utils/plan-page-text";
import { PlanCard } from "../components/plan-card";
import { BillingNotice } from "../../../app_platform/billing/components/billing-notice";
import { FiscalProfileModal } from "../../../app_platform/billing/components/fiscal-profile-modal";
import { fiscalCountryOf } from "../../../app_platform/billing/utils/fiscal-profile";

export const OnboardingPlanPage: React.FC = () => {
  const {
    changingPlan,
    currentStatus,
    plans,
    interval,
    toggleInterval,
    loading,
    selectingKey,
    currency,
    billing,
    selectPlan,
  } = useOnboardingPlans();

  return (
    <>
      <PageMeta title="Elige tu plan" description="Elige el plan de RepairOps para tu taller" />
      <main className="min-h-screen bg-gray-50 px-4 py-10 dark:bg-gray-950 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <div className="mb-8 flex flex-col items-center gap-2 text-center">
            <BrandMark className="size-12 rounded-2xl" />
            <h1 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">
              Elige el plan de tu taller
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {planPageText(changingPlan, currentStatus)}
            </p>
            {changingPlan && (
              <Link
                to="/platform/subscription"
                className="inline-flex min-h-11 items-center text-sm font-medium text-brand-500 hover:underline"
              >
                Ver mi suscripción y mis pagos
              </Link>
            )}
          </div>

          <div className="mb-8 flex justify-center">
            <div className="inline-flex rounded-full bg-gray-100 p-1 dark:bg-white/5">
              <button
                type="button"
                aria-pressed={interval === "month"}
                onClick={() => interval !== "month" && toggleInterval()}
                className={`min-h-11 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  interval === "month"
                    ? "bg-white text-gray-800 shadow-theme-xs dark:bg-gray-800 dark:text-white/90"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white/90"
                }`}
              >
                Mensual
              </button>
              <button
                type="button"
                aria-pressed={interval === "year"}
                onClick={() => interval !== "year" && toggleInterval()}
                className={`min-h-11 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  interval === "year"
                    ? "bg-white text-gray-800 shadow-theme-xs dark:bg-gray-800 dark:text-white/90"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white/90"
                }`}
              >
                Anual (2 meses gratis)
              </button>
            </div>
          </div>

          {billing.error && (
            <p role="alert" className="mb-4 text-center text-sm text-error-500">
              {billing.error}
            </p>
          )}
          <div className="mb-4 empty:mb-0">
            <BillingNotice
              progress={billing.progress}
              checkoutUrl={billing.checkoutUrl}
              unavailable={billing.unavailable}
            />
          </div>
          <FiscalProfileModal
            isOpen={billing.needsProfile}
            country={fiscalCountryOf(currency)}
            onClose={billing.closeProfile}
          />

          {loading ? (
            <div className="flex justify-center py-16">
              <Loader />
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan) => (
                <PlanCard
                  key={plan.key}
                  plan={plan}
                  interval={interval}
                  highlighted={plan.key === "crecimiento"}
                  loading={selectingKey === plan.key}
                  disabled={selectingKey !== null}
                  onSelect={() => selectPlan(plan.key)}
                />
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
};
