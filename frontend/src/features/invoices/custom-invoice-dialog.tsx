import { useState } from "react";

import { CrudDialog } from "@/components/crud-dialog";
import { ChooseOption, idOrNull, SelectField, TextAreaField, TextField } from "@/components/form";
import { useInvoiceTemplates } from "@/features/invoice-templates/api";
import { useAllUnits } from "@/features/units/api";
import { addDays, monthStart, thisMonth, today } from "@/lib/format";
import { useForm } from "@/lib/use-form";

import { useRemoveInvoice, useSaveCustomInvoice } from "./api";
import { blankLine, CustomLines } from "./custom-lines";
import { InvoiceActions } from "./invoice-actions";
import type { CustomInvoiceBody, CustomInvoiceForm, Invoice } from "./types";

const OTHER = "other";

const toForm = (invoice?: Invoice): CustomInvoiceForm =>
  invoice
    ? {
        for: invoice.rental_unit ? String(invoice.rental_unit) : OTHER,
        party_name: invoice.party_name,
        party_email: invoice.party_email,
        party_address: invoice.party_address,
        template: String(invoice.template.id),
        month: invoice.period.slice(0, 7),
        issued_on: invoice.issued_on,
        due_on: invoice.due_on ?? "",
        notes: invoice.notes,
        lines: invoice.lines.map((line) => ({
          description: line.description,
          quantity: line.quantity ?? "1",
          unit_price: line.unit_price ?? line.total,
          vat_rate: String(line.vat_rate ?? 0),
        })),
      }
    : {
        for: "",
        party_name: "",
        party_email: "",
        party_address: "",
        template: "",
        month: thisMonth(),
        issued_on: today(),
        due_on: addDays(today(), 7),
        notes: "",
        lines: [blankLine()],
      };

const toBody = (form: CustomInvoiceForm): CustomInvoiceBody => {
  const other = form.for === OTHER;
  return {
    rental_unit: other ? null : Number(form.for),
    party_name: other ? form.party_name : "",
    party_email: other ? form.party_email : "",
    party_address: other ? form.party_address : "",
    template: idOrNull(form.template),
    period: monthStart(form.month),
    issued_on: form.issued_on,
    due_on: form.due_on || null,
    notes: form.notes,
    lines: form.lines.map((line) => ({ ...line, vat_rate: Number(line.vat_rate) })),
  };
};

/**
 * Making an invoice by hand, or opening one: who it's for, the invoice template it goes out on,
 * its dates and its lines. A paid one is read-only until it's marked unpaid.
 */
export function CustomInvoiceDialog({
  invoice: opened,
  onClose,
}: {
  invoice?: Invoice;
  onClose: () => void;
}) {
  const [invoice, setInvoice] = useState(opened);
  const { form, set } = useForm(() => toForm(opened));
  const [templateTouched, setTemplateTouched] = useState(!!opened);
  const units = useAllUnits();
  const templates = useInvoiceTemplates();
  const save = useSaveCustomInvoice(invoice?.id);
  const remove = useRemoveInvoice(invoice);
  const paid = !!invoice?.paid_on;

  // The unit's own template, else the default, until a template is picked by hand.
  const templateFor = (unitId: string) => {
    const list = templates.data ?? [];
    const mine = list.find((t) => t.rental_units.includes(Number(unitId)));
    return String((mine ?? list.find((t) => t.is_default))?.id ?? "");
  };
  const template = templateTouched || !templates.data ? form.template : templateFor(form.for);

  // A new one stays open once made, so it can be downloaded or emailed straight away.
  const submit = () =>
    paid
      ? onClose()
      : save.mutate(toBody({ ...form, template }), { onSuccess: invoice ? onClose : setInvoice });

  return (
    <CrudDialog
      onOpenChange={(open) => !open && onClose()}
      title={invoice ? `Invoice ${invoice.number} for ${invoice.rental_unit_name}` : "New invoice"}
      description={
        paid
          ? "It's marked paid, so it can't change. Mark it unpaid first."
          : invoice
            ? "Changes show on its PDF straight away."
            : "For anything that isn't rent or a municipal bill: a deposit, a repair, a fee."
      }
      onSubmit={submit}
      saving={save.isPending}
      error={save.error?.message}
      onDelete={
        invoice && !paid ? () => remove.mutate(invoice.id, { onSuccess: onClose }) : undefined
      }
      deleteLabel={invoice ? `invoice ${invoice.number}` : undefined}
    >
      <fieldset disabled={paid} className="grid min-w-0 gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            id="ci-for"
            label="For"
            required
            value={form.for}
            onChange={(value) => set("for", value)}
          >
            <ChooseOption />
            {units.data?.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
                {unit.tenant_name ? ` · ${unit.tenant_name}` : ""}
              </option>
            ))}
            <option value={OTHER}>Someone else</option>
          </SelectField>
          <SelectField
            id="ci-template"
            label="Invoice template"
            value={template}
            onChange={(value) => {
              setTemplateTouched(true);
              set("template", value);
            }}
          >
            {templates.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.is_default && t.name !== "Default" ? " (default)" : ""}
              </option>
            ))}
          </SelectField>
        </div>
        {form.for === OTHER && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id="ci-name"
              label="Name"
              required
              value={form.party_name}
              onChange={(value) => set("party_name", value)}
            />
            <TextField
              id="ci-email"
              label="Email (optional)"
              type="email"
              value={form.party_email}
              onChange={(value) => set("party_email", value)}
            />
            <TextAreaField
              id="ci-address"
              label="Address (optional)"
              fieldClassName="sm:col-span-2"
              value={form.party_address}
              onChange={(value) => set("party_address", value)}
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <TextField
            id="ci-month"
            label="Month"
            fieldClassName="col-span-2 sm:col-span-1"
            type="month"
            required
            value={form.month}
            onChange={(value) => set("month", value)}
          />
          <TextField
            id="ci-issued"
            label="Invoice date"
            type="date"
            required
            value={form.issued_on}
            onChange={(value) => set("issued_on", value)}
          />
          <TextField
            id="ci-due"
            label="Due"
            type="date"
            value={form.due_on}
            onChange={(value) => set("due_on", value)}
          />
        </div>

        <CustomLines lines={form.lines} onChange={(lines) => set("lines", lines)} />

        <TextField
          id="ci-notes"
          label="Notes (optional)"
          value={form.notes}
          onChange={(value) => set("notes", value)}
        />
      </fieldset>

      {invoice && <InvoiceActions invoice={invoice} onUnpaid={setInvoice} />}
    </CrudDialog>
  );
}
