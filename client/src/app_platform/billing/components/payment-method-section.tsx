import type { FC } from "react";
import { usePaymentMethod } from "../hooks/use-payment-method";
import { CardForm } from "./card-form";
import { PaymentMethodCard } from "./payment-method-card";
import { ThreeDsVerification } from "./three-ds-verification";
import type { PaymentMethodSectionProps } from "../props/payment-method-section-props";

export const PaymentMethodSection: FC<PaymentMethodSectionProps> = ({ canManage, report }) => {
  const payment = usePaymentMethod(report);

  if (payment.attempt)
    return (
      <ThreeDsVerification
        attempt={payment.attempt}
        timedOut={payment.verifyTimedOut}
        onClose={payment.closeAttempt}
      />
    );
  if (payment.data)
    return (
      <CardForm
        card={payment.card}
        data={payment.data}
        acceptedTerms={payment.acceptedTerms}
        acceptedPersonalData={payment.acceptedPersonalData}
        saving={payment.working}
        onChange={payment.setCardField}
        onAcceptTerms={payment.setAcceptedTerms}
        onAcceptPersonalData={payment.setAcceptedPersonalData}
        onSubmit={payment.submit}
        onCancel={payment.cancel}
      />
    );
  return (
    <PaymentMethodCard
      method={payment.method}
      canManage={canManage}
      working={payment.working}
      onEdit={payment.start}
    />
  );
};
