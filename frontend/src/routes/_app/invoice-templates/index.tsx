import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { CrudDialog, useCrudDialog } from "@/components/crud-dialog";
import { Field, NativeSelect } from "@/components/form";
import { EmptyState, flexCell, Page, TableSkeleton } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAll, useRemove, useSave } from "@/lib/api";
import type { InvoiceTemplate, PaymentMethod, RentalUnit } from "@/lib/types";

export const Route = createFileRoute("/_app/invoice-templates/")({
  staticData: { title: "Invoice templates" },
  component: InvoiceTemplatesPage,
});

type Form = Omit<InvoiceTemplate, "id" | "has_payment_details">;

const TEXT_FIELDS = [
  "from_name",
  "from_address",
  "email",
  "phone",
  "bank_name",
  "account_holder",
  "account_number",
  "branch_code",
  "account_type",
  "footer",
] as const;

const toForm = (row?: InvoiceTemplate): Form => ({
  name: row?.name ?? "",
  is_default: row?.is_default ?? false,
  rental_units: row?.rental_units ?? [],
  ...(Object.fromEntries(TEXT_FIELDS.map((key) => [key, row?.[key] ?? ""])) as Pick<
    Form,
    (typeof TEXT_FIELDS)[number]
  >),
});

/** Accounts a tenant can pay into. */
const isBankAccount = (method: PaymentMethod) =>
  method.kind === "bank_account" || method.kind === "savings_account";

function InvoiceTemplatesPage() {
  const templates = useAll<InvoiceTemplate>("invoice-templates");
  const units = useAll<RentalUnit>("units");
  const methods = useAll<PaymentMethod>("payment-methods");
  const dialog = useCrudDialog<InvoiceTemplate, Form>(toForm);
  const save = useSave<Form & { id?: number }>("invoice-templates", "Invoice template");
  const remove = useRemove("invoice-templates", "Invoice template");
  const { form, set, editing } = dialog;

  const rows = templates.data;
  const unitName = (id: number) => units.data?.find((unit) => unit.id === id)?.name ?? "?";
  // Which template each unit is on, so a unit can't be ticked on two.
  const owner = new Map<number, InvoiceTemplate>();
  for (const template of rows ?? [])
    for (const unit of template.rental_units) owner.set(unit, template);

  const fillFrom = (id: string) => {
    const method = methods.data?.find((m) => String(m.id) === id);
    if (!method) return;
    set("bank_name", method.institution);
    set("account_holder", method.account_holder);
    set("account_number", method.account_number);
    set("branch_code", method.branch_code);
    set("account_type", method.kind === "savings_account" ? "Savings" : "Cheque");
    if (!method.account_number)
      toast.warning(
        `${method.name} has no account number yet. Add it under Payment methods, or type it here.`,
      );
  };

  const toggleUnit = (id: number, on: boolean) =>
    set(
      "rental_units",
      on ? [...form.rental_units, id] : form.rental_units.filter((unit) => unit !== id),
    );

  const text = (key: (typeof TEXT_FIELDS)[number], label: string, type = "text") => (
    <Field label={label} htmlFor={`it-${key}`}>
      <Input
        id={`it-${key}`}
        type={type}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );

  return (
    <Page
      description="What each unit's invoice PDFs say about who they're from and where to pay. Units without a template, and the owner's invoices, use the default."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> New template
        </Button>
      }
    >
      {templates.isPending ? (
        <TableSkeleton />
      ) : rows?.length ? (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead>
                <TableHead className="hidden sm:table-cell">Units</TableHead>
                <TableHead className="text-right">Pays into</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={flexCell}>
                    {row.name}{" "}
                    {row.is_default && (
                      <Badge variant="secondary" className="align-top">
                        Default
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground sm:table-cell">
                    {row.rental_units.length
                      ? row.rental_units.map(unitName).join(", ")
                      : row.is_default
                        ? "Every other unit, and the owner"
                        : "—"}
                  </TableCell>
                  <TableCell className="max-w-40 truncate text-right">
                    {row.has_payment_details ? (
                      `${row.bank_name} · ••${row.account_number.slice(-4)}`
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">No bank details</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState title="No invoice templates yet" />
      )}

      <CrudDialog
        open={dialog.open}
        onOpenChange={(open) => {
          dialog.setOpen(open);
          if (!open) save.reset();
        }}
        title={editing ? `Edit ${editing.name}` : "New invoice template"}
        description="Printed on the invoice PDFs of the units it's for. Tenants pay with the invoice number as the reference."
        onSubmit={() =>
          save.mutate({ id: editing?.id, ...form }, { onSuccess: () => dialog.setOpen(false) })
        }
        saving={save.isPending}
        error={save.error?.message}
        onDelete={editing && !editing.is_default ? () => remove.mutate(editing.id) : undefined}
        deleteLabel={editing?.name}
      >
        <Field label="Template name" htmlFor="it-name">
          <Input
            id="it-name"
            required
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </Field>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">For these units</legend>
          {units.data
            ?.filter((unit) => unit.is_active || form.rental_units.includes(unit.id))
            .map((unit) => {
              const elsewhere = owner.get(unit.id);
              const taken = !!elsewhere && elsewhere.id !== editing?.id;
              return (
                <label
                  key={unit.id}
                  className="flex items-center gap-2 text-sm"
                  title={taken ? `On the ${elsewhere.name} template` : undefined}
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={form.rental_units.includes(unit.id)}
                    disabled={taken}
                    onChange={(e) => toggleUnit(unit.id, e.target.checked)}
                  />
                  {unit.name}
                  {taken && <span className="text-muted-foreground">· {elsewhere.name}</span>}
                </label>
              );
            })}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={form.is_default}
              disabled={editing?.is_default}
              onChange={(e) => set("is_default", e.target.checked)}
            />
            Default: every other unit, and the owner's invoices
          </label>
        </fieldset>

        <h4 className="text-sm font-medium">From</h4>
        {text("from_name", "Name")}
        <Field label="Address" htmlFor="it-from_address">
          <Textarea
            id="it-from_address"
            rows={3}
            value={form.from_address}
            onChange={(e) => set("from_address", e.target.value)}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("email", "Email", "email")}
          {text("phone", "Phone", "tel")}
        </div>

        <h4 className="text-sm font-medium">Where tenants pay</h4>
        <Field label="Fill from payment method" htmlFor="it-method">
          <NativeSelect id="it-method" value="" onChange={(e) => fillFrom(e.target.value)}>
            <option value="">
              {methods.data?.some(isBankAccount)
                ? "Choose a bank account…"
                : "No bank accounts under Payment methods"}
            </option>
            {methods.data?.filter(isBankAccount).map((method) => (
              <option key={method.id} value={method.id}>
                {method.name}
                {method.institution ? ` · ${method.institution}` : ""}
                {method.last4 ? ` · ••${method.last4}` : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          {text("bank_name", "Bank")}
          {text("account_holder", "Account holder")}
          {text("account_number", "Account number")}
          {text("branch_code", "Branch code")}
          {text("account_type", "Account type")}
        </div>
        <Field label="Note at the bottom" htmlFor="it-footer">
          <Textarea
            id="it-footer"
            rows={2}
            placeholder="e.g. Send proof of payment to …"
            value={form.footer}
            onChange={(e) => set("footer", e.target.value)}
          />
        </Field>
      </CrudDialog>
    </Page>
  );
}
