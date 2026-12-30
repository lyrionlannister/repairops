import { container } from "tsyringe";
import { CHARGE_APPLIED_HOOK } from "./services/charge-applied.hook.js";
import { FISCAL_PROFILE_SAVED_HOOK } from "./services/fiscal-profile-saved.hook.js";
import { InvoiceRequestService } from "./services/invoice-request.service.js";

/** Al importarse, las reacciones de cobro por defecto quedan reemplazadas por las reales. */
container.register(CHARGE_APPLIED_HOOK, { useToken: InvoiceRequestService });
container.register(FISCAL_PROFILE_SAVED_HOOK, { useToken: InvoiceRequestService });
