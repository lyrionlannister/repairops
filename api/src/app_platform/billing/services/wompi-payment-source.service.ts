import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { BusinessError } from "../../../core/http/business-error.js";
import { WompiPaymentSourceDao } from "../daos/wompi-payment-source.dao.js";
import type {
  WompiPaymentSource,
  WompiPaymentSourceFailure,
} from "../entities/wompi-payment-source.entity.js";
import type { RegisterWompiPaymentSourceDto } from "../dtos/register-wompi-payment-source.dto.js";
import {
  createPaymentSource,
  getPaymentSource,
  WompiRequestError,
  type WompiPaymentSourceData,
  type WompiThreeDsAuth,
} from "../clients/wompi.client.js";
import { WOMPI_THREE_DS_TIMEOUT_MINUTES } from "../constants.js";

export interface WompiPaymentSourceProgress {
  source: WompiPaymentSource;
  challenge: WompiThreeDsAuth | null;
  // Solo la llamada que activa la fuente lo recibe en true.
  activated: boolean;
}

const failureOf = (data: WompiPaymentSourceData): WompiPaymentSourceFailure => {
  if (data.extra?.three_ds_auth?.current_step === "SUPPORTED_VERSION") return "not_supported";
  return data.status === "ERROR" ? "authentication_error" : "declined";
};

// Alta y 3DS de las tarjetas. Una fuente solo queda activa cuando Wompi la
// reporta AVAILABLE; lo que diga el navegador no cuenta.
@singleton()
export class WompiPaymentSourceService {
  constructor(private wompiPaymentSourceDao: WompiPaymentSourceDao) {}

  async register(
    data: RegisterWompiPaymentSourceDto,
    customerEmail: string,
  ): Promise<WompiPaymentSourceProgress> {
    const created = await this.createInWompi(data, customerEmail);
    const brand = data.brand?.trim().toUpperCase() ?? null;
    const source = await this.wompiPaymentSourceDao.createPending({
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
    return this.apply(source, created);
  }

  // Se consulta a Wompi antes de vencer: un desafío aprobado en el último
  // segundo no se pierde.
  async refresh(source: WompiPaymentSource): Promise<WompiPaymentSourceProgress> {
    if (source.status !== "pending") return { source, challenge: null, activated: false };
    return this.apply(source, await getPaymentSource(source.wompiSourceId));
  }

  private async apply(
    source: WompiPaymentSource,
    data: WompiPaymentSourceData,
  ): Promise<WompiPaymentSourceProgress> {
    if (data.status === "AVAILABLE") {
      const active = await this.wompiPaymentSourceDao.activate(source.id);
      if (active) return { source: active, challenge: null, activated: true };
    } else if (data.status !== "PENDING") {
      await this.wompiPaymentSourceDao.fail(source.id, failureOf(data));
    } else if (
      await this.wompiPaymentSourceDao.isOlderThan(source.id, WOMPI_THREE_DS_TIMEOUT_MINUTES)
    ) {
      await this.wompiPaymentSourceDao.fail(source.id, "expired");
    } else {
      return { source, challenge: data.extra?.three_ds_auth ?? null, activated: false };
    }
    const resolved = await this.wompiPaymentSourceDao.findById(source.id);
    return { source: resolved!, challenge: null, activated: false };
  }

  private async createInWompi(
    data: RegisterWompiPaymentSourceDto,
    customerEmail: string,
  ): Promise<WompiPaymentSourceData> {
    try {
      return await createPaymentSource({
        type: data.type,
        token: data.token,
        customerEmail,
        acceptanceToken: data.acceptanceToken,
        acceptPersonalAuth: data.acceptPersonalAuth,
        threeDs:
          data.type === "CARD"
            ? {
                fullName: data.cardHolder.trim(),
                browserInfo: {
                  browser_color_depth: data.browserInfo.colorDepth,
                  browser_screen_height: data.browserInfo.screenHeight,
                  browser_screen_width: data.browserInfo.screenWidth,
                  browser_language: data.browserInfo.language,
                  browser_user_agent: data.browserInfo.userAgent,
                  browser_tz: data.browserInfo.timezone,
                },
              }
            : null,
      });
    } catch (error) {
      logger.error("Wompi no registró la fuente de pago", error);
      if (error instanceof WompiRequestError && error.status < 500) {
        throw new BusinessError(
          "Wompi no aceptó la tarjeta. Revisa los datos e intenta de nuevo.",
          422,
        );
      }
      throw new BusinessError("Wompi no está respondiendo. Intenta de nuevo en unos minutos.", 502);
    }
  }
}
