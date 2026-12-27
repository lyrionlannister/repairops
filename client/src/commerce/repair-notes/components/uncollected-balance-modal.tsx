import type { FC } from "react";
import { Button } from "@ui/button/button";
import { Modal } from "@ui/modal/modal";
import { formatCurrency } from "../utils/format";
import type { UncollectedBalanceModalProps } from "../props/uncollected-balance-modal-props";

export const UncollectedBalanceModal: FC<UncollectedBalanceModalProps> = ({
  isOpen,
  balance,
  canSkip,
  saving,
  onChoose,
  onClose,
}) => (
  <Modal label="Saldo sin cobrar" isOpen={isOpen} onClose={onClose} className="mx-4 max-w-lg p-6">
    <h3 className="pr-12 text-lg font-semibold text-gray-800 dark:text-white/90">
      Falta cobrar {formatCurrency(balance)}
    </h3>
    <div className="mt-5 space-y-3 text-sm text-gray-600 dark:text-gray-400">
      <p>
        Vas a crear la nota como entregada y tiene saldo. Si registras el cobro, la nota se guarda
        como lista y se abre el cobro para entregarla: el dinero entra a caja o queda a crédito.
      </p>
      {canSkip ? (
        <p>
          Si la entregas sin registrar el cobro, ese dinero no aparecerá en caja ni como deuda del
          cliente, y la entrega ya no se puede deshacer. Queda anotado en la bitácora.
        </p>
      ) : (
        <p>Tu rol no permite entregar sin registrar el cobro.</p>
      )}
    </div>
    <div className="mt-6 flex flex-col gap-2">
      <Button type="button" variant="primary" onClick={() => onChoose("collect")} disabled={saving}>
        {saving ? "Guardando..." : "Registrar el cobro"}
      </Button>
      {canSkip && (
        <Button type="button" variant="outline" onClick={() => onChoose("skip")} disabled={saving}>
          Entregar sin registrar el cobro
        </Button>
      )}
      <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
        Volver a la nota
      </Button>
    </div>
  </Modal>
);
