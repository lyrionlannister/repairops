import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useApiClient } from "@common/hooks/use-api-client";
import { usePermissions } from "@common/hooks/use-permissions";
import type { PlanSummary } from "../types/plan";
import type { BillingPortalResponse } from "../types/whatsapp-package";
import type {
  WompiAcceptance,
  WompiCardForm,
  WompiPaymentSource,
  WompiPendingPayment,
} from "../types/wompi";
import { fullExpYear, tokenizeCard } from "../utils/wompi-tokenize";
import { returnNotice } from "../utils/subscription";

const EMPTY_CARD: WompiCardForm = {
  number: "",
  cvc: "",
  expMonth: "",
  expYear: "",
  cardHolder: "",
};

const errorOf = async (response: Response, fallback: string): Promise<string> => {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
};

export const useSubscriptionPage = () => {
  const { apiClient } = useApiClient();
  const { can } = usePermissions();
  const canManage = can("billing.manage");
  const [searchParams] = useSearchParams();
  const [summary, setSummary] = useState<PlanSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<WompiPaymentSource | null>(null);
  const [pending, setPending] = useState<WompiPendingPayment | null>(null);
  const [acceptance, setAcceptance] = useState<WompiAcceptance | null>(null);
  const [card, setCard] = useState<WompiCardForm>(EMPTY_CARD);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPersonalData, setAcceptedPersonalData] = useState(false);
  const [editingCard, setEditingCard] = useState(false);
  const [saving, setSaving] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadWompi = useCallback(async () => {
    const [sourceRes, pendingRes] = await Promise.all([
      apiClient("/billing/wompi/payment-source"),
      apiClient("/billing/wompi/pending-payment"),
    ]);
    if (sourceRes.ok)
      setSource(
        ((await sourceRes.json()) as { paymentSource: WompiPaymentSource | null }).paymentSource,
      );
    if (pendingRes.ok)
      setPending(
        ((await pendingRes.json()) as { pendingPayment: WompiPendingPayment | null })
          .pendingPayment,
      );
  }, [apiClient]);

  useEffect(() => {
    let active = true;
    (async () => {
      const response = await apiClient("/billing/plan");
      if (!active) return;
      const plan = response.ok ? ((await response.json()) as PlanSummary) : null;
      setSummary(plan);
      if (plan?.billingProvider === "wompi") await loadWompi();
      if (active) setLoading(false);
    })().catch(() => setLoading(false));
    return () => {
      active = false;
    };
  }, [apiClient, loadWompi]);

  const isWompi = summary?.billingProvider === "wompi";
  const showCardForm = isWompi && canManage && (editingCard || source === null);

  useEffect(() => {
    if (!showCardForm || acceptance) return;
    apiClient("/billing/wompi/acceptance")
      .then(async (response) => {
        if (response.ok) setAcceptance((await response.json()) as WompiAcceptance);
        else setError(await errorOf(response, "No se pudo conectar con Wompi"));
      })
      .catch(() => setError("No se pudo conectar con Wompi"));
  }, [apiClient, showCardForm, acceptance]);

  const setCardField = useCallback((field: keyof WompiCardForm, value: string) => {
    setCard((prev) => ({ ...prev, [field]: value }));
  }, []);

  const registerCard = useCallback(async () => {
    if (!acceptance) return;
    if (!acceptedTerms || !acceptedPersonalData) {
      setError("Debes aceptar los términos de Wompi y autorizar el tratamiento de datos.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const token = await tokenizeCard(acceptance.apiUrl, acceptance.publicKey, card);
      const response = await apiClient("/billing/wompi/payment-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "CARD",
          token: token.id,
          acceptanceToken: acceptance.acceptanceToken,
          acceptPersonalAuth: acceptance.personalDataAuthToken,
          brand: token.brand,
          lastFour: token.lastFour,
          expMonth: Number(token.expMonth),
          expYear: fullExpYear(token.expYear),
        }),
      });
      if (!response.ok) {
        setError(await errorOf(response, "No se pudo registrar la tarjeta"));
        return;
      }
      setSource(((await response.json()) as { paymentSource: WompiPaymentSource }).paymentSource);
      setCard(EMPTY_CARD);
      setEditingCard(false);
      setAcceptance(null);
      setAcceptedTerms(false);
      setAcceptedPersonalData(false);
      setSuccess("Tarjeta registrada.");
      await loadWompi();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar la tarjeta");
    } finally {
      setSaving(false);
    }
  }, [acceptance, acceptedTerms, acceptedPersonalData, apiClient, card, loadWompi]);

  const openStripePortal = useCallback(async () => {
    setPortalLoading(true);
    setError(null);
    const response = await apiClient("/billing/portal", { method: "POST" });
    if (!response.ok) {
      setError(await errorOf(response, "No se pudo abrir el portal de suscripción"));
      setPortalLoading(false);
      return;
    }
    window.location.href = ((await response.json()) as BillingPortalResponse).url;
  }, [apiClient]);

  const cancelEditCard = useCallback(() => {
    setEditingCard(false);
    setCard(EMPTY_CARD);
    setError(null);
  }, []);

  return {
    summary,
    loading,
    canManage,
    isWompi,
    source,
    pending,
    acceptance,
    card,
    acceptedTerms,
    acceptedPersonalData,
    showCardForm,
    saving,
    portalLoading,
    error,
    success,
    notice: returnNotice(searchParams),
    setCardField,
    setAcceptedTerms,
    setAcceptedPersonalData,
    registerCard,
    startEditCard: () => setEditingCard(true),
    cancelEditCard,
    openStripePortal,
  };
};
