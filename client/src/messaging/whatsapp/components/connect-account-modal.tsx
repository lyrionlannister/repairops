import type { FC } from "react";

import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { Field } from "@ui/field/field";
import { Label } from "@ui/inputs/label";
import { Modal } from "@ui/modal/modal";

import type { ConnectAccountModalProps } from "../props/connect-account-modal-props";
import { CONNECT_ACCOUNT_FIELDS, whatsappWebhookUrl } from "../utils/format";

export const ConnectAccountModal: FC<ConnectAccountModalProps> = ({
  isOpen,
  onClose,
  form,
  onFormChange,
  connecting,
  onSubmit,
}) => (
  <Modal label="Conectar cuenta propia" isOpen={isOpen} onClose={onClose} className="mx-4 max-w-lg p-6 sm:p-8">
    <h2 className="mb-2 text-lg font-semibold text-gray-800 dark:text-gray-100">
      Conectar cuenta propia
    </h2>
    <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">
      Pega las credenciales de tu app y tu WABA de Meta. Se validan contra Meta antes de guardarse y
      los secretos nunca se vuelven a mostrar.
    </p>
    <div className="mb-4 rounded-lg bg-gray-50 p-3 text-xs text-gray-600 dark:bg-white/5 dark:text-gray-300">
      <p className="mb-1 font-medium">URL del webhook para tu app de Meta</p>
      <code className="break-all">{whatsappWebhookUrl()}</code>
    </div>
    <form onSubmit={onSubmit} className="space-y-4">
      {CONNECT_ACCOUNT_FIELDS.map((field) => (
        <Field key={field.key}>
          <Label className="text-gray-500">{field.label}</Label>
          <Input
            type={field.secret ? "password" : "text"}
            value={form[field.key]}
            onChange={(event) => onFormChange({ ...form, [field.key]: event.target.value })}
            hint={field.hint}
            required
            disabled={connecting}
          />
        </Field>
      ))}
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={connecting}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" disabled={connecting}>
          {connecting ? "Validando con Meta..." : "Conectar"}
        </Button>
      </div>
    </form>
  </Modal>
);
