import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { CheckField, LabelOptions, SelectField, TextAreaField, TextField } from "@/components/form";

import { useRemovePaymentMethod, useSavePaymentMethod } from "./api";
import {
  PAYMENT_METHOD_KINDS,
  type PaymentMethod,
  type PaymentMethodForm,
  type PaymentMethodKind,
} from "./types";

const toForm = (row?: PaymentMethod): PaymentMethodForm => ({
  name: row?.name ?? "",
  kind: row?.kind ?? "bank_account",
  institution: row?.institution ?? "",
  last4: row?.last4 ?? "",
  account_holder: row?.account_holder ?? "",
  account_number: row?.account_number ?? "",
  branch_code: row?.branch_code ?? "",
  opening_balance: row ? String(row.opening_balance) : "0",
  is_active: row?.is_active ?? true,
  notes: row?.notes ?? "",
});

export const usePaymentMethodDialog = () => useCrudDialog<PaymentMethod, PaymentMethodForm>(toForm);

export function PaymentMethodDialog({
  dialog,
}: {
  dialog: ReturnType<typeof usePaymentMethodDialog>;
}) {
  const { form, set, editing } = dialog;
  return (
    <RecordDialog
      dialog={dialog}
      save={useSavePaymentMethod()}
      remove={useRemovePaymentMethod()}
      toBody={(form) => form}
      title={editing ? "Edit payment method" : "Add payment method"}
      deleteLabel={editing?.name}
    >
      <TextField
        id="pm-name"
        label="Name"
        required
        value={form.name}
        onChange={(value) => set("name", value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          id="pm-kind"
          label="Type"
          value={form.kind}
          onChange={(value) => set("kind", value as PaymentMethodKind)}
        >
          <LabelOptions labels={PAYMENT_METHOD_KINDS} />
        </SelectField>
        <TextField
          id="pm-institution"
          label="Bank / issuer"
          value={form.institution}
          onChange={(value) => set("institution", value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          id="pm-last4"
          label="Last 4 digits"
          inputMode="numeric"
          maxLength={4}
          pattern="\d{4}"
          value={form.last4}
          onChange={(value) => set("last4", value.replace(/\D/g, ""))}
        />
        <TextField
          id="pm-opening"
          label="Opening balance (R)"
          hint="Balance when you started tracking."
          type="number"
          step="0.01"
          value={form.opening_balance}
          onChange={(value) => set("opening_balance", value)}
        />
      </div>
      {(form.kind === "bank_account" || form.kind === "savings_account") && (
        <div className="grid gap-3 rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">
            Only needed for an account tenants pay into: invoice templates can be filled from it.
          </p>
          <TextField
            id="pm-holder"
            label="Account holder"
            value={form.account_holder}
            onChange={(value) => set("account_holder", value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="pm-account"
              label="Account number"
              inputMode="numeric"
              value={form.account_number}
              onChange={(value) => set("account_number", value)}
            />
            <TextField
              id="pm-branch"
              label="Branch code"
              inputMode="numeric"
              value={form.branch_code}
              onChange={(value) => set("branch_code", value)}
            />
          </div>
        </div>
      )}
      <CheckField
        label="Active (shown when logging payments)"
        checked={form.is_active}
        onChange={(value) => set("is_active", value)}
      />
      <TextAreaField
        id="pm-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
