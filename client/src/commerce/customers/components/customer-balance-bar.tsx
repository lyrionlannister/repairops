import type { FC } from "react";
import { HandCoins } from "lucide-react";
import { Button } from "@ui/button/button";
import { formatMoney } from "../utils/format";
import type { CustomerBalanceBarProps } from "../props/customer-tabs-props";

export const CustomerBalanceBar: FC<CustomerBalanceBarProps> = ({
  balance,
  available,
  onRegisterPayment,
}) => (
  <div className="flex items-center justify-between gap-3">
    <div className="min-w-0">
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {balance > 0 ? "Debe" : "Sin deudas"}
        {available > 0 && ` · crédito libre ${formatMoney(available)}`}
      </p>
      <p
        className={`text-xl font-semibold tabular-nums ${balance > 0 ? "text-error-600 dark:text-error-400" : "text-gray-800 dark:text-white/90"}`}
      >
        {formatMoney(balance)}
      </p>
    </div>
    {balance > 0 && (
      <Button
        variant="primary"
        className="min-h-11 shrink-0"
        startIcon={<HandCoins className="size-4" />}
        onClick={onRegisterPayment}
      >
        Registrar abono
      </Button>
    )}
  </div>
);
