import { createFileRoute } from "@tanstack/react-router";
import { Banknote, CreditCard, Landmark, PiggyBank, Plus, Wallet } from "lucide-react";

import { CrudDialog, useCrudDialog } from "@/components/crud-dialog";
import { FilterBar } from "@/components/filter-bar";
import { CheckField, LabelOptions, SelectField, TextAreaField, TextField } from "@/components/form";
import { EmptyState, Page, TableSkeleton } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { useList, useRemove, useSave } from "@/lib/queries";
import { PAYMENT_METHOD_KINDS, type PaymentMethod, type PaymentMethodKind } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/payment-methods/")({
  staticData: { title: "Payment methods" },
  component: PaymentMethodsPage,
});

const ICONS: Record<PaymentMethodKind, typeof Wallet> = {
  bank_account: Landmark,
  savings_account: PiggyBank,
  credit_card: CreditCard,
  debit_card: CreditCard,
  cash: Banknote,
  other: Wallet,
};

type Form = {
  name: string;
  kind: PaymentMethodKind;
  institution: string;
  last4: string;
  account_holder: string;
  account_number: string;
  branch_code: string;
  opening_balance: string;
  is_active: boolean;
  notes: string;
};

const toForm = (row?: PaymentMethod): Form => ({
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

function PaymentMethodsPage() {
  const { data: rows, isPending } = useList<PaymentMethod>("payment-methods");
  const dialog = useCrudDialog<PaymentMethod, Form>(toForm);
  const save = useSave<Form & { id?: number }>("payment-methods", "Payment method");
  const remove = useRemove("payment-methods", "Payment method");
  const { form, set, editing } = dialog;

  return (
    <Page
      filters={<FilterBar />}
      description="The cards and accounts money moves through. Balance is all-time; in, out and moved follow the filters."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add payment method
        </Button>
      }
    >
      {isPending && !rows ? (
        <TableSkeleton rows={3} />
      ) : rows?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => {
            const Icon = ICONS[row.kind];
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => dialog.openEdit(row)}
                className={cn(
                  "grid gap-4 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/50",
                  !row.is_active && "opacity-60",
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{row.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {PAYMENT_METHOD_KINDS[row.kind]}
                      {row.institution && ` · ${row.institution}`}
                      {row.last4 && ` · ••${row.last4}`}
                    </div>
                  </div>
                  {!row.is_active && <Badge variant="outline">Inactive</Badge>}
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Balance</div>
                  <div className="text-xl font-semibold tabular-nums">
                    {formatMoney(row.balance)}
                  </div>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    In {formatMoney(row.income)}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400">
                    Out {formatMoney(row.expense)}
                  </span>
                </div>
                {(row.moved_in > 0 || row.moved_out > 0) && (
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>Moved in {formatMoney(row.moved_in)}</span>
                    <span>Moved out {formatMoney(row.moved_out)}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No payment methods yet">
          Add the bank account your rent goes into.
        </EmptyState>
      )}

      <CrudDialog
        open={dialog.open}
        onOpenChange={(open) => {
          dialog.setOpen(open);
          if (!open) save.reset();
        }}
        title={editing ? "Edit payment method" : "Add payment method"}
        onSubmit={() =>
          save.mutate({ id: editing?.id, ...form }, { onSuccess: () => dialog.setOpen(false) })
        }
        saving={save.isPending}
        error={save.error?.message}
        onDelete={editing ? () => remove.mutate(editing.id) : undefined}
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
      </CrudDialog>
    </Page>
  );
}
