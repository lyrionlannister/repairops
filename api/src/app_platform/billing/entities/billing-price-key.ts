export type BillingPriceKey =
  | "plan_basico_monthly"
  | "plan_basico_yearly"
  | "plan_crecimiento_monthly"
  | "plan_crecimiento_yearly"
  | "plan_cadena_monthly"
  | "plan_cadena_yearly"
  | "extra_user_monthly"
  | "extra_branch_monthly"
  | "whatsapp_pack_500"
  | "whatsapp_pack_1000"
  | "whatsapp_pack_2500";

export type BillingPriceInterval = "month" | "year" | "one_time";
