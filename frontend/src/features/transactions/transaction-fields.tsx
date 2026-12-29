import type { ReactNode } from "react";

import { Field, RecordOptions, SelectField, TextAreaField, TextField } from "@/components/form";
import { useAllBeneficiaries } from "@/features/beneficiaries/api";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { useAllUnits } from "@/features/units/api";

import { AccountSelect } from "./account-select";
import { KindPicker } from "./kind-picker";
import { TagPicker } from "./tag-picker";
import { defaultTransferTarget } from "./transaction-form";
import type { TransactionForm, TransactionKind } from "./types";

/** An account and direction the money can't leave, as on a bank statement's line. */
export type FixedSide = { account: string; direction: "income" | "expense" };

/** A transaction's fields, for the dialog that logs one and wherever else one is edited. */
export function TransactionFields({
  form,
  set,
  fixed,
  children,
}: {
  form: TransactionForm;
  set: <K extends keyof TransactionForm>(key: K, value: TransactionForm[K]) => void;
  fixed?: FixedSide;
  /** Goes between the tags and the reference. */
  children?: ReactNode;
}) {
  const methods = useAllPaymentMethods();
  const units = useAllUnits();
  const people = useAllBeneficiaries();
  const isIncome = form.kind === "income";
  const isTransfer = form.kind === "transfer";
  const moneyIn = fixed?.direction === "income";

  const chooseKind = (kind: TransactionKind) => {
    set("kind", kind);
    if (fixed) {
      // The fixed account stays on its side; only the other side is open.
      const other =
        kind === "transfer" ? defaultTransferTarget(methods.data, fixed.account) : fixed.account;
      set("payment_method", kind === "transfer" && moneyIn ? other : fixed.account);
      set("transfer_to", kind === "transfer" ? (moneyIn ? fixed.account : other) : "");
    } else if (kind === "transfer" && !form.transfer_to)
      set("transfer_to", defaultTransferTarget(methods.data, form.payment_method));
  };

  const chooseSource = (id: string) => {
    set("payment_method", id);
    if (id === form.transfer_to) set("transfer_to", "");
  };

  return (
    <>
      <KindPicker
        value={form.kind}
        kinds={fixed && [fixed.direction, "transfer"]}
        onChange={chooseKind}
      />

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
            exclude={moneyIn ? fixed.account : undefined}
            disabled={fixed?.direction === "expense"}
            onChange={chooseSource}
          />
          <AccountSelect
            id="tx-to"
            label="To"
            value={form.transfer_to}
            exclude={form.payment_method}
            disabled={moneyIn}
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
              disabled={!!fixed}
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

      {children}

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
    </>
  );
}
