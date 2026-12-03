"use client";
import { InlineCell } from "@/components/ui/inline-cell";
import { ExpensePaymentFields, type ExpensePaymentInfo } from "./expense-payment-fields";
import { expensePaymentLabel } from "@/lib/expense-payments";

export function InlineExpensePayment({ expense, editable, onSave }: {
  expense: ExpensePaymentInfo & { name: string }; editable: boolean;
  onSave: (payment: { paymentMethod: string; creditCardId: string }) => Promise<void>;
}) {
  return <InlineCell label={`Pagamento — ${expense.name}`} value={{ paymentMethod: expense.paymentMethod || "", creditCardId: expense.creditCardId || "" }} display={expensePaymentLabel(expense)} editable={editable} onSave={onSave}>
    {(payment, change, busy) => <fieldset disabled={busy}><ExpensePaymentFields paymentMethod={payment.paymentMethod} creditCardId={payment.creditCardId} selectedCard={expense.creditCard} onChange={change} /></fieldset>}
  </InlineCell>;
}
