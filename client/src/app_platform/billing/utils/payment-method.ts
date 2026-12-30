import type { ApiClient, CardRegistration, PaymentPreparation } from "../types/billing-action";
import type {
  BrowserInfo,
  CardForm,
  PaymentMethod,
  PaymentMethodPreparation,
  TokenizationData,
} from "../types/payment-method";
import { postBilling } from "./billing-request";
import { isHttpsUrl, tokenizationData, tokenizeCard } from "./card-tokenize";

const failure = (error: unknown) => ({
  kind: "error" as const,
  message: error instanceof Error ? error.message : "No se pudo registrar el método de pago.",
});

/**
 * Pide cómo registrar un método de pago. Una página alojada se abre de inmediato; la
 * tokenización devuelve los datos para el formulario de tarjeta.
 */
export const preparePaymentMethod = async (
  api: ApiClient,
  openUrl: (url: string) => void,
): Promise<PaymentPreparation> => {
  const result = await postBilling(api, "/billing/payment-method/prepare");
  if (result.kind !== "ok") return result;
  try {
    const { type, data } = (await result.response.json()) as PaymentMethodPreparation;
    if (type !== "hosted_page") return { kind: "tokenization", data: tokenizationData(data) };
    if (!isHttpsUrl(data.url)) throw new Error("No se pudo abrir la página de pago.");
    openUrl(data.url);
    return { kind: "redirected" };
  } catch (error) {
    return failure(error);
  }
};

/** Tokeniza la tarjeta en el navegador y registra el método solo con el token. */
export const registerCard = async (
  api: ApiClient,
  data: TokenizationData,
  card: CardForm,
  browserInfo: BrowserInfo,
): Promise<CardRegistration> => {
  try {
    const token = await tokenizeCard(data, card);
    const result = await postBilling(api, "/billing/payment-method", {
      data: {
        type: "CARD",
        token: token.id,
        brand: token.brand,
        last4: token.lastFour,
        expiryMonth: token.expMonth,
        expiryYear: token.expYear,
        cardHolder: card.cardHolder.trim(),
        acceptanceToken: data.acceptanceToken,
        personalDataToken: data.personalDataToken,
        browserInfo,
      },
    });
    if (result.kind !== "ok") return result;
    return { kind: "registered", method: (await result.response.json()) as PaymentMethod };
  } catch (error) {
    return failure(error);
  }
};
