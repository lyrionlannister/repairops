import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useApiClient } from "@common/hooks/use-api-client";
import { usePermissions } from "@common/hooks/use-permissions";
import type { PlanSummary } from "../types/plan";
import type { BillingPortalResponse } from "../types/whatsapp-package";
import type {
  WompiAcceptance,
  WompiCardAttempt,
  WompiCardForm,
  WompiPaymentSource,
  WompiPendingPayment,
} from "../types/wompi";
import { fullExpYear, tokenizeCard } from "../utils/wompi-tokenize";
import { browserInfo } from "../utils/three-ds";
import { returnNotice } from "../utils/subscription";
import { useCardAttempt } from "./use-card-attempt";
import { useWompiRenewal } from "./use-wompi-renewal";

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

  const load = useCallback(async () => {
    try {
      const response = await apiClient("/billing/plan");
      const plan = response.ok ? ((await response.json()) as PlanSummary) : null;
      setSummary(plan);
      if (plan?.billingProvider === "wompi") await loadWompi();
    } catch {
      setError("No se pudo cargar tu suscripción. Actualiza la página.");
    } finally {
      setLoading(false);
    }
  }, [apiClient, loadWompi]);

  useEffect(() => {
    void load();
  }, [load]);

  const { attempt, setAttempt } = useCardAttempt(load);
  const renewal = useWompiRenewal(load);

  const isWompi = summary?.billingProvider === "wompi";
  const showCardForm = isWompi && canManage && !attempt && (editingCard || source === null);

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
    try {
      const token = await tokenizeCard(acceptance.apiUrl, acceptance.publicKey, card);
      const response = await apiClient("/billing/wompi/payment-source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "CARD",
          token: token.id,
          cardHolder: card.cardHolder.trim(),
          browserInfo: browserInfo(),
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
      const created = (await response.json()) as WompiCardAttempt;
      setAttempt(created);
      setCard(EMPTY_CARD);
      setEditingCard(false);
      if (created.status !== "pending") await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar la tarjeta");
    } finally {
      // Wompi acepta cada token de aceptación una sola vez: otro intento,
      // también tras un error, pide tokens nuevos y vuelve a mostrar los textos.
      setAcceptance(null);
      setAcceptedTerms(false);
      setAcceptedPersonalData(false);
      setSaving(false);
    }
  }, [acceptance, acceptedTerms, acceptedPersonalData, apiClient, card, load, setAttempt]);

  const closeAttempt = useCallback(() => {
    if (attempt?.status !== "active") setEditingCard(true);
    setAttempt(null);
  }, [attempt, setAttempt]);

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
    attempt,
    renewal,
    notice: returnNotice(searchParams),
    setCardField,
    setAcceptedTerms,
    setAcceptedPersonalData,
    registerCard,
    closeAttempt,
    startEditCard: () => setEditingCard(true),
    cancelEditCard,
    openStripePortal,
  };
};
