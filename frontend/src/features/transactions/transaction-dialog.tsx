import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { Field, RecordOptions, SelectField, TextAreaField, TextField } from "@/components/form";
import { useAllBeneficiaries } from "@/features/beneficiaries/api";
import { PaymentBills } from "@/features/bills";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { useAllUnits } from "@/features/units/api";

import { AccountSelect } from "./account-select";
import { useRemoveTransaction, useSaveTransaction } from "./api";
import { KindPicker } from "./kind-picker";
import { TagPicker } from "./tag-picker";
import { defaultTransferTarget, toBody, toForm } from "./transaction-form";
import type { Transaction, TransactionForm, TransactionKind } from "./types";

const LOG_TITLES: Record<TransactionKind, string> = {
  income: "Log income",
  expense: "Log expense",
  transfer: "Log transfer",
};

export const useTransactionDialog = () => useCrudDialog<Transaction, TransactionForm>(toForm);

export function TransactionDialog({ dialog }: { dialog: ReturnType<typeof useTransactionDialog> }) {
  const { form, set, editing } = dialog;
  const methods = useAllPaymentMethods();
  const units = useAllUnits();
  const people = useAllBeneficiaries();
  const isIncome = form.kind === "income";
  const isTransfer = form.kind === "transfer";

  const chooseKind = (kind: TransactionKind) => {
    set("kind", kind);
    if (kind === "transfer" && !form.transfer_to)
      set("transfer_to", defaultTransferTarget(methods.data, form.payment_method));
  };

  const chooseSource = (id: string) => {
    set("payment_method", id);
    if (id === form.transfer_to) set("transfer_to", "");
  };

  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveTransaction()}
      remove={useRemoveTransaction()}
      toBody={toBody}
      title={editing ? "Edit transaction" : LOG_TITLES[form.kind]}
      deleteLabel="this transaction"
    >
      <KindPicker value={form.kind} onChange={chooseKind} />

      <div className="grid grid-cols-2 gap-3">
        <TextField
          id="tx-amount"
          label="Amount (R)"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          autoFocus
          value={form.amount}
          onChange={(value) => set("amount", value)}
        />
        <TextField
          id="tx-date"
          label="Date"
          type="date"
          required
          value={form.date}
          onChange={(value) => set("date", value)}
        />
      </div>

      <TextField
        id="tx-description"
        label="Description (optional)"
        placeholder={
          isTransfer
            ? "Rent to savings"
            : isIncome
              ? "Rent March – Flat A"
              : "Plumber – geyser valve"
        }
        value={form.description}
        onChange={(value) => set("description", value)}
      />

      {isTransfer ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <AccountSelect
            id="tx-from"
            label="From"
            value={form.payment_method}
            onChange={chooseSource}
          />
          <AccountSelect
            id="tx-to"
            label="To"
            value={form.transfer_to}
            exclude={form.payment_method}
            onChange={(id) => set("transfer_to", id)}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <AccountSelect
              id="tx-method"
              label="Payment method"
              value={form.payment_method}
              onChange={(id) => set("payment_method", id)}
            />
            <SelectField
              id="tx-unit"
              label="Rental unit"
              value={form.rental_unit}
              onChange={(value) => set("rental_unit", value)}
            >
              <option value="">General / not unit-specific</option>
              <RecordOptions rows={units.data} />
            </SelectField>
          </div>

          <SelectField
            id="tx-beneficiary"
            label="Beneficiary"
            hint={
              isIncome
                ? "Who the money came from (optional)."
                : "Who received the money (optional)."
            }
            value={form.beneficiary}
            onChange={(value) => set("beneficiary", value)}
          >
            <option value="">None</option>
            <RecordOptions rows={people.data} />
          </SelectField>

          <Field label="Tags">
            <TagPicker value={form.tags} onChange={(tags) => set("tags", tags)} />
          </Field>
        </>
      )}

      {editing?.kind === "expense" && form.kind === "expense" && (
        <PaymentBills key={editing.id} transaction={editing} />
      )}

      <TextField
        id="tx-reference"
        label="Reference"
        value={form.reference}
        onChange={(value) => set("reference", value)}
      />
      <TextAreaField
        id="tx-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
