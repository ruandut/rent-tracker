import { idOrNull } from "@/components/form";
import type { PaymentMethod } from "@/features/payment-methods/types";
import { today } from "@/lib/format";

import type { Transaction, TransactionBody, TransactionForm, TransactionKind } from "./types";

export const toForm = (row?: Transaction): TransactionForm => ({
  kind: row?.kind ?? "expense",
  amount: row ? String(row.amount) : "",
  date: row?.date ?? today(),
  description: row?.description ?? "",
  payment_method: row ? String(row.payment_method) : "",
  transfer_to: row?.transfer_to ? String(row.transfer_to) : "",
  rental_unit: row?.rental_unit ? String(row.rental_unit) : "",
  beneficiary: row?.beneficiary ? String(row.beneficiary) : "",
  tags: row?.tags ?? [],
  reference: row?.reference ?? "",
  notes: row?.notes ?? "",
});

export const toBody = (form: TransactionForm): TransactionBody => ({
  ...form,
  payment_method: Number(form.payment_method),
  transfer_to: form.kind === "transfer" ? idOrNull(form.transfer_to) : null,
  rental_unit: idOrNull(form.rental_unit),
  beneficiary: idOrNull(form.beneficiary),
});

/** Where a new transfer most likely goes: savings, unless that is where it is coming from. */
export const defaultTransferTarget = (methods: PaymentMethod[] = [], from: string) => {
  const others = methods.filter((m) => m.is_active && String(m.id) !== from);
  const target = others.find((m) => m.kind === "savings_account") ?? others[0];
  return target ? String(target.id) : "";
};

/** A new one's accounts. It starts from the bank account: that's where rent lands and most bills
 * are paid from. */
export function startingAccounts(kind: TransactionKind, methods: PaymentMethod[] = []) {
  const active = methods.filter((method) => method.is_active);
  const first = active.find((method) => method.kind === "bank_account") ?? active[0];
  const from = first ? String(first.id) : "";
  return {
    payment_method: from,
    transfer_to: kind === "transfer" ? defaultTransferTarget(methods, from) : "",
  };
}
