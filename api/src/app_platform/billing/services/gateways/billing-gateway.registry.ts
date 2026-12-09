import { singleton } from "tsyringe";
import type { BillingProvider } from "../../../../core/tenancy/tenant-region.js";
import type { BillingGateway } from "./billing-gateway.js";
import { StripeBillingGateway } from "./stripe-billing.gateway.js";
import { WompiBillingGateway } from "./wompi-billing.gateway.js";

@singleton()
export class BillingGatewayRegistry {
  private gateways: Record<BillingProvider, BillingGateway>;

  constructor(stripe: StripeBillingGateway, wompi: WompiBillingGateway) {
    this.gateways = { stripe, wompi };
  }

  forProvider(provider: BillingProvider): BillingGateway {
    return this.gateways[provider];
  }
}
