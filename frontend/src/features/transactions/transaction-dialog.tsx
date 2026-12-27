import { Check } from "lucide-react";

import { PaymentBills } from "@/components/bill-payments";
import { CrudDialog, useCrudDialog } from "@/components/crud-dialog";
import {
  ChooseOption,
  Field,
  idOrNull,
  NativeSelect,
  RecordOptions,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/form";
import { colorClass } from "@/components/tag-pill";
import type { Beneficiary } from "@/features/beneficiaries/types";
import type { PaymentMethod } from "@/features/payment-methods/types";
import type { Tag } from "@/features/tags/types";
import type { RentalUnit } from "@/features/units/types";
import { today } from "@/lib/format";
import { useAll, useRemove, useSave } from "@/lib/queries";
import { cn } from "@/lib/utils";

import type { Transaction, TransactionKind } from "./types";

export type TransactionForm = {
  kind: TransactionKind;
  amount: string;
  date: string;
  description: string;
  payment_method: string;
  transfer_to: string;
  rental_unit: string;
  beneficiary: string;
  tags: number[];
  reference: string;
  notes: string;
};

export const toTransactionForm = (row?: Transaction): TransactionForm => ({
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

const LOG_TITLES: Record<TransactionKind, string> = {
  income: "Log income",
  expense: "Log expense",
  transfer: "Log transfer",
};

const KIND_LABELS: Record<TransactionKind, string> = {
  income: "Money in",
  expense: "Money out",
  transfer: "Transfer",
};

/** Where a new transfer most likely goes: savings, unless that is where it is coming from. */
export const defaultTransferTarget = (methods: PaymentMethod[] = [], from: string) => {
  const others = methods.filter((m) => m.is_active && String(m.id) !== from);
  const target = others.find((m) => m.kind === "savings_account") ?? others[0];
  return target ? String(target.id) : "";
};

function AccountSelect({
  id,
  methods,
  value,
  exclude,
  onChange,
}: {
  id: string;
  methods?: PaymentMethod[];
  value: string;
  exclude?: string;
  onChange: (value: string) => void;
}) {
  return (
    <NativeSelect id={id} required value={value} onChange={(e) => onChange(e.target.value)}>
      <ChooseOption />
      {methods
        ?.filter((m) => (m.is_active || String(m.id) === value) && String(m.id) !== exclude)
        .map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.last4 ? ` ••${m.last4}` : ""}
          </option>
        ))}
    </NativeSelect>
  );
}

export function TransactionDialog({
  dialog,
}: {
  dialog: ReturnType<typeof useCrudDialog<Transaction, TransactionForm>>;
}) {
  const { form, set, editing } = dialog;
  const methods = useAll<PaymentMethod>("payment-methods");
  const units = useAll<RentalUnit>("units");
  const people = useAll<Beneficiary>("beneficiaries");
  const tags = useAll<Tag>("tags");
  const save = useSave<Record<string, unknown> & { id?: number }>("transactions", "Transaction");
  const remove = useRemove("transactions", "Transaction");

  const submit = () =>
    save.mutate(
      {
        id: editing?.id,
        ...form,
        payment_method: Number(form.payment_method),
        transfer_to: isTransfer ? idOrNull(form.transfer_to) : null,
        rental_unit: idOrNull(form.rental_unit),
        beneficiary: idOrNull(form.beneficiary),
      },
      { onSuccess: () => dialog.setOpen(false) },
    );

  const isIncome = form.kind === "income";
  const isTransfer = form.kind === "transfer";

  const toggleTag = (id: number) =>
    set("tags", form.tags.includes(id) ? form.tags.filter((t) => t !== id) : [...form.tags, id]);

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
    <CrudDialog
      open={dialog.open}
      onOpenChange={(open) => {
        dialog.setOpen(open);
        if (!open) save.reset();
      }}
      title={editing ? "Edit transaction" : LOG_TITLES[form.kind]}
      onSubmit={submit}
      saving={save.isPending}
      error={save.error?.message}
      onDelete={editing ? () => remove.mutate(editing.id) : undefined}
      deleteLabel="this transaction"
    >
      <div
        className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
        role="radiogroup"
        aria-label="Direction"
      >
        {(["income", "expense", "transfer"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={form.kind === kind}
            onClick={() => chooseKind(kind)}
            className={cn(
              "rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
              form.kind === kind && "bg-background text-foreground shadow-sm",
              form.kind === kind && kind === "income" && "text-emerald-600 dark:text-emerald-400",
              form.kind === kind && kind === "expense" && "text-rose-600 dark:text-rose-400",
            )}
          >
            {KIND_LABELS[kind]}
          </button>
        ))}
      </div>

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
          <Field label="From" htmlFor="tx-from">
            <AccountSelect
              id="tx-from"
              methods={methods.data}
              value={form.payment_method}
              onChange={chooseSource}
            />
          </Field>
          <Field label="To" htmlFor="tx-to">
            <AccountSelect
              id="tx-to"
              methods={methods.data}
              value={form.transfer_to}
              exclude={form.payment_method}
              onChange={(id) => set("transfer_to", id)}
            />
          </Field>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Payment method" htmlFor="tx-method">
              <AccountSelect
                id="tx-method"
                methods={methods.data}
                value={form.payment_method}
                onChange={(id) => set("payment_method", id)}
              />
            </Field>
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
            <div className="flex flex-wrap gap-1.5">
              {tags.data?.map((tag) => {
                const on = form.tags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTag(tag.id)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
                      on
                        ? cn(colorClass(tag.color), "border-transparent")
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {on && <Check className="size-3" />}
                    {tag.name}
                  </button>
                );
              })}
              {tags.data?.length === 0 && (
                <span className="text-sm text-muted-foreground">No tags yet.</span>
              )}
            </div>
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
    </CrudDialog>
  );
}
