import { Link } from "react-router";
import { Smartphone } from "lucide-react";
import { PageShell } from "@common/components/page-shell/page-shell";
import { useCustomerDetail } from "../hooks/use-customer-detail";
import { CustomerProfileCard } from "../components/customer-profile-card";
import { CustomerCreditCard } from "../components/customer-credit-card";
import { CustomerDebtsCard } from "../components/customer-debts-card";
import { CustomerPaymentsCard } from "../components/customer-payments-card";
import { CustomerBalanceBar } from "../components/customer-balance-bar";
import { CustomerHistoryList } from "../components/customer-history-list";
import { FilterChips } from "@ui/list/filter-chips";
import { useCustomerTabs } from "../hooks/use-customer-tabs";
import { customerTabOptions, layawayRows, noteRows, saleRows } from "../utils/history-rows";
import { RegisterPaymentModal } from "../components/register-payment-modal";

export const CustomerDetailPage: React.FC = () => {
  const { customer, loading, saving, error, credit, debts, profile, history, payment } =
    useCustomerDetail();
  const { tab, setTab } = useCustomerTabs();

  if (!customer) {
    return (
      <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
        {loading ? "Cargando cliente..." : "Cliente no encontrado."}
      </div>
    );
  }

  return (
    <PageShell
      scrollHeader
      title={customer.name}
      description="Datos, crédito, deudas e historial del cliente."
      action={
        <Link
          to={`/commerce/customers/${customer.id}/devices`}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-white/3"
        >
          <Smartphone className="size-4" />
          Historial de equipos
        </Link>
      }
    >
      <div className="sticky -top-4 z-20 flex flex-col gap-2 bg-gray-50 py-2 md:-top-6 dark:bg-gray-950">
        <CustomerBalanceBar
          balance={credit.balance}
          available={credit.available}
          onRegisterPayment={payment.open}
        />
        <FilterChips
          label="Secciones del cliente"
          options={customerTabOptions({
            notes: history.notes.length,
            debts: debts.length,
            payments: payment.items.length,
            sales: history.sales.length,
            layaways: history.layaways.length,
          })}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === "notes" && (
        <CustomerHistoryList rows={noteRows(history.notes)} empty="Aún no tiene reparaciones." />
      )}
      {tab === "debts" && <CustomerDebtsCard debts={debts} />}
      {tab === "payments" && <CustomerPaymentsCard payments={payment.items} />}
      {tab === "sales" && (
        <CustomerHistoryList rows={saleRows(history.sales)} empty="Aún no tiene ventas." />
      )}
      {tab === "layaways" && (
        <CustomerHistoryList
          rows={layawayRows(history.layaways, customer.name)}
          empty="Aún no tiene apartados."
        />
      )}
      {tab === "profile" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <CustomerProfileCard
            customer={customer}
            editing={profile.editing}
            draft={profile.draft}
            saving={saving}
            error={error}
            onDraftChange={profile.setDraft}
            onStart={profile.start}
            onCancel={profile.cancel}
            onSave={profile.save}
          />
          <CustomerCreditCard
            limit={credit.limit}
            balance={credit.balance}
            available={credit.available}
            usedPct={credit.usedPct}
            draft={credit.draft}
            dirty={credit.dirty}
            saving={saving}
            onDraftChange={credit.setDraft}
            onSave={credit.save}
          />
        </div>
      )}

      <RegisterPaymentModal
        isOpen={payment.modalOpen}
        form={payment.form}
        balance={credit.balance}
        saving={payment.saving}
        error={payment.error}
        onFormChange={payment.setForm}
        onClose={payment.close}
        onSubmit={payment.submit}
      />
    </PageShell>
  );
};
