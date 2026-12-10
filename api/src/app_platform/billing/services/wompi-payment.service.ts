import { singleton } from "tsyringe";
import { BusinessError } from "../../../core/http/business-error.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import { WompiChargeDao } from "../daos/wompi-charge.dao.js";
import { WompiPaymentSourceDao } from "../daos/wompi-payment-source.dao.js";
import type { Subscription } from "../entities/subscription.entity.js";
import type { WompiPaymentSource } from "../entities/wompi-payment-source.entity.js";
import type { RegisterWompiPaymentSourceDto } from "../dtos/register-wompi-payment-source.dto.js";
import {
  createPaymentSource,
  apiUrl,
  getAcceptanceTokens,
  wompiPublicKey,
  type WompiAcceptanceTokens,
} from "../clients/wompi.client.js";
import { MissingSubscriptionError } from "./plan-limit.service.js";
import { WompiChargeService } from "./wompi-charge.service.js";

export interface WompiPaymentSourceSummary {
  type: WompiPaymentSource["type"];
  brand: string | null;
  lastFour: string | null;
  expMonth: number | null;
  expYear: number | null;
  autoCharge: boolean;
}

export interface WompiPendingPayment {
  amount: string;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
  checkoutUrl: string;
}

const toSummary = (source: WompiPaymentSource): WompiPaymentSourceSummary => ({
  type: source.type,
  brand: source.brand,
  lastFour: source.lastFour,
  expMonth: source.expMonth,
  expYear: source.expYear,
  autoCharge: source.autoCharge,
});

@singleton()
export class WompiPaymentService {
  constructor(
    private subscriptionDao: SubscriptionDao,
    private wompiPaymentSourceDao: WompiPaymentSourceDao,
    private wompiChargeDao: WompiChargeDao,
    private wompiChargeService: WompiChargeService,
  ) {}

  // apiUrl: el navegador tokeniza la tarjeta directo contra Wompi (sandbox o
  // producción según la configuración); el número nunca pasa por este API.
  async acceptance(): Promise<WompiAcceptanceTokens & { publicKey: string; apiUrl: string }> {
    await this.requireWompiSubscription();
    return { publicKey: wompiPublicKey(), apiUrl: apiUrl(), ...(await getAcceptanceTokens()) };
  }

  async activeSource(): Promise<WompiPaymentSourceSummary | null> {
    await this.requireWompiSubscription();
    const source = await this.wompiPaymentSourceDao.findActive();
    return source ? toSummary(source) : null;
  }

  async registerSource(
    data: RegisterWompiPaymentSourceDto,
    customerEmail: string,
  ): Promise<WompiPaymentSourceSummary> {
    await this.requireWompiSubscription();
    const created = await createPaymentSource({
      type: data.type,
      token: data.token,
      customerEmail,
      acceptanceToken: data.acceptanceToken,
      acceptPersonalAuth: data.acceptPersonalAuth,
    });
    if (created.status !== "AVAILABLE") {
      throw new BusinessError("Wompi no aprobó el método de pago. Intenta con otra tarjeta.");
    }
    const brand = data.brand?.trim().toUpperCase() ?? null;
    const source = await this.wompiPaymentSourceDao.replaceActive({
      wompiSourceId: String(created.id),
      type: data.type,
      brand,
      lastFour: data.lastFour ?? null,
      expMonth: data.expMonth ?? null,
      expYear: data.expYear ?? null,
      customerEmail,
      // La marca la reporta la tokenización del navegador: si mintiera, el
      // cobro 3RI lo rechaza Wompi y el ciclo cae a Web Checkout.
      autoCharge: data.type === "CARD" && brand === "MASTERCARD",
    });
    return toSummary(source);
  }

  async pendingPayment(): Promise<WompiPendingPayment | null> {
    const subscription = await this.requireWompiSubscription();
    const charge = await this.wompiChargeDao.findPendingCheckout(subscription.id);
    if (!charge) return null;
    const source = await this.wompiPaymentSourceDao.findActive();
    return {
      amount: charge.amount,
      currency: charge.currency,
      periodStart: charge.periodStart,
      periodEnd: charge.periodEnd,
      checkoutUrl: this.wompiChargeService.checkoutUrl(charge, source?.customerEmail ?? null),
    };
  }

  private async requireWompiSubscription(): Promise<Subscription> {
    const subscription = await this.subscriptionDao.findCurrent();
    if (!subscription) throw new MissingSubscriptionError();
    if (subscription.tenant!.billingProvider !== "wompi") {
      throw new BusinessError("Este taller no paga con Wompi", 400);
    }
    return subscription;
  }
}
