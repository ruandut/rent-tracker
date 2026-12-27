import { toast } from "sonner";

import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/form";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import type { PaymentMethod } from "@/features/payment-methods/types";
import { useAllUnits } from "@/features/units/api";

import { useInvoiceTemplates, useRemoveInvoiceTemplate, useSaveInvoiceTemplate } from "./api";
import type { InvoiceTemplate, InvoiceTemplateForm } from "./types";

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

/** Accounts a tenant can pay into. */
const isBankAccount = (method: PaymentMethod) =>
  method.kind === "bank_account" || method.kind === "savings_account";

const toForm = (row?: InvoiceTemplate): InvoiceTemplateForm => ({
  name: row?.name ?? "",
  is_default: row?.is_default ?? false,
  rental_units: row?.rental_units ?? [],
  ...(Object.fromEntries(TEXT_FIELDS.map((key) => [key, row?.[key] ?? ""])) as Pick<
    InvoiceTemplateForm,
    (typeof TEXT_FIELDS)[number]
  >),
});

export const useInvoiceTemplateDialog = () =>
  useCrudDialog<InvoiceTemplate, InvoiceTemplateForm>(toForm);

export function InvoiceTemplateDialog({
  dialog,
}: {
  dialog: ReturnType<typeof useInvoiceTemplateDialog>;
}) {
  const { form, set, editing } = dialog;
  const units = useAllUnits();
  const methods = useAllPaymentMethods();
  const templates = useInvoiceTemplates();

  // Which template each unit is on, so a unit can't be ticked on two.
  const owner = new Map<number, InvoiceTemplate>();
  for (const template of templates.data ?? [])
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
    <TextField
      id={`it-${key}`}
      label={label}
      type={type}
      value={form[key]}
      onChange={(value) => set(key, value)}
    />
  );

  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveInvoiceTemplate()}
      remove={useRemoveInvoiceTemplate()}
      toBody={(form) => form}
      title={editing ? `Edit ${editing.name}` : "New invoice template"}
      description="Printed on the invoice PDFs of the units it's for. Tenants pay with the invoice number as the reference."
      deleteLabel={editing?.name}
      canDelete={(row) => !row.is_default}
    >
      <TextField
        id="it-name"
        label="Template name"
        required
        value={form.name}
        onChange={(value) => set("name", value)}
      />

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">For these units</legend>
        {units.data
          ?.filter((unit) => unit.is_active || form.rental_units.includes(unit.id))
          .map((unit) => {
            const elsewhere = owner.get(unit.id);
            const taken = !!elsewhere && elsewhere.id !== editing?.id;
            return (
              <CheckField
                key={unit.id}
                label={
                  <>
                    {unit.name}
                    {taken && <span className="text-muted-foreground">· {elsewhere.name}</span>}
                  </>
                }
                title={taken ? `On the ${elsewhere.name} template` : undefined}
                checked={form.rental_units.includes(unit.id)}
                disabled={taken}
                onChange={(on) => toggleUnit(unit.id, on)}
              />
            );
          })}
        <CheckField
          label="Default: every other unit, and the owner's invoices"
          checked={form.is_default}
          disabled={editing?.is_default}
          onChange={(value) => set("is_default", value)}
        />
      </fieldset>

      <h4 className="text-sm font-medium">From</h4>
      {text("from_name", "Name")}
      <TextAreaField
        id="it-from_address"
        label="Address"
        rows={3}
        value={form.from_address}
        onChange={(value) => set("from_address", value)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {text("email", "Email", "email")}
        {text("phone", "Phone", "tel")}
      </div>

      <h4 className="text-sm font-medium">Where tenants pay</h4>
      <SelectField id="it-method" label="Fill from payment method" value="" onChange={fillFrom}>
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
      </SelectField>
      <div className="grid gap-3 sm:grid-cols-2">
        {text("bank_name", "Bank")}
        {text("account_holder", "Account holder")}
        {text("account_number", "Account number")}
        {text("branch_code", "Branch code")}
        {text("account_type", "Account type")}
      </div>
      <TextAreaField
        id="it-footer"
        label="Note at the bottom"
        placeholder="e.g. Send proof of payment to …"
        value={form.footer}
        onChange={(value) => set("footer", value)}
      />
    </RecordDialog>
  );
}
