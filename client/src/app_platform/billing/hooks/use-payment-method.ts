import { useCallback, useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { BillingFailure } from "../types/billing-action";
import type { CardForm, PaymentMethod, TokenizationData } from "../types/payment-method";
import { billingFailure, postBilling } from "../utils/billing-request";
import { preparePaymentMethod, registerCard } from "../utils/payment-method";
import { browserInfo, THREE_DS_POLL_MS } from "../utils/three-ds";

const EMPTY_CARD: CardForm = { number: "", cvc: "", expMonth: "", expYear: "", cardHolder: "" };

/** El servidor vence la verificación a los 5 minutos; se deja margen. */
const MAX_VERIFY_POLLS = 150;

/**
 * Método de pago del taller: consulta, registro y verificación del banco. La tarjeta solo vive
 * en el estado del formulario y se descarta al enviarla.
 *
 * @param report Recibe las peticiones de cobro que no se aceptaron.
 */
export const usePaymentMethod = (report: (failure: BillingFailure) => void) => {
  const { apiClient } = useApiClient();
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [attempt, setAttempt] = useState<PaymentMethod | null>(null);
  const [data, setData] = useState<TokenizationData | null>(null);
  const [card, setCard] = useState<CardForm>(EMPTY_CARD);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPersonalData, setAcceptedPersonalData] = useState(false);
  const [working, setWorking] = useState(false);
  const [verifyTimedOut, setVerifyTimedOut] = useState(false);

  const load = useCallback(async () => {
    const response = await apiClient("/billing/payment-method").catch(() => null);
    if (!response) return;
    if (!response.ok) {
      report(await billingFailure(response));
      return;
    }
    const current = ((await response.json()) as { paymentMethod: PaymentMethod | null })
      .paymentMethod;
    if (current?.status === "pending_authentication") setAttempt(current);
    else setMethod(current);
  }, [apiClient, report]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingId = attempt?.status === "pending_authentication" ? attempt.id : null;

  useEffect(() => {
    if (!pendingId) return;
    let active = true;
    let timer = 0;
    let polls = 0;
    setVerifyTimedOut(false);
    const poll = async () => {
      const result = await postBilling(apiClient, `/billing/payment-method/${pendingId}/refresh`);
      const next = result.kind === "ok" ? ((await result.response.json()) as PaymentMethod) : null;
      if (!active) return;
      if (next) setAttempt(next);
      if (next && next.status !== "pending_authentication") {
        if (next.status === "available") setMethod(next);
      } else if (++polls < MAX_VERIFY_POLLS) timer = window.setTimeout(poll, THREE_DS_POLL_MS);
      else setVerifyTimedOut(true);
    };
    timer = window.setTimeout(poll, THREE_DS_POLL_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [apiClient, pendingId]);

  const closeForm = useCallback(() => {
    setData(null);
    setCard(EMPTY_CARD);
    setAcceptedTerms(false);
    setAcceptedPersonalData(false);
  }, []);

  const start = useCallback(async () => {
    setWorking(true);
    const result = await preparePaymentMethod(apiClient, (url) => window.location.assign(url));
    if (result.kind === "tokenization") setData(result.data);
    else if (result.kind !== "redirected") report(result);
    setWorking(false);
  }, [apiClient, report]);

  const submit = useCallback(async () => {
    if (!data || !acceptedTerms || !acceptedPersonalData) return;
    setWorking(true);
    const result = await registerCard(apiClient, data, card, browserInfo());
    /* Los tokens de aceptación valen una sola vez: cualquier otro intento pide unos nuevos. */
    closeForm();
    if (result.kind !== "registered") report(result);
    else if (result.method.status === "available") setMethod(result.method);
    else setAttempt(result.method);
    setWorking(false);
  }, [apiClient, data, card, acceptedTerms, acceptedPersonalData, closeForm, report]);

  return {
    method,
    attempt,
    data,
    card,
    acceptedTerms,
    acceptedPersonalData,
    working,
    verifyTimedOut,
    setCardField: useCallback((field: keyof CardForm, value: string) => {
      setCard((previous) => ({ ...previous, [field]: value }));
    }, []),
    setAcceptedTerms,
    setAcceptedPersonalData,
    start,
    submit,
    cancel: closeForm,
    closeAttempt: () => setAttempt(null),
  };
};
