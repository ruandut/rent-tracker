import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Undo2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DownloadInvoiceButton, EmailInvoiceButton, useUnpay } from "@/components/bill-invoices";
import { CrudDialog } from "@/components/crud-dialog";
import { Field, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, useAll, useRemove } from "@/lib/api";
import { formatMoney, parseLocal, thisMonth, toIso, today } from "@/lib/format";
import type { Invoice, InvoiceTemplate, RentalUnit } from "@/lib/types";

type Line = { description: string; quantity: string; unit_price: string; vat_rate: string };

type Form = {
  /** A unit's id, or "other" for someone who isn't a unit. */
  for: string;
  party_name: string;
  party_email: string;
  party_address: string;
  template: string;
  month: string;
  issued_on: string;
  due_on: string;
  notes: string;
  lines: Line[];
};

const blankLine = (): Line => ({ description: "", quantity: "1", unit_price: "", vat_rate: "0" });

const weekAfter = (iso: string) => {
  const day = parseLocal(iso);
  return toIso(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 7));
};

const toForm = (invoice?: Invoice): Form =>
  invoice
    ? {
        for: invoice.rental_unit ? String(invoice.rental_unit) : "other",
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
        due_on: weekAfter(today()),
        notes: "",
        lines: [blankLine()],
      };

/** A line's total as the server will work it out: quantity × price, rounded, plus VAT. */
function lineTotal(line: Line) {
  const excl = Math.round(Number(line.quantity || 0) * Number(line.unit_price || 0) * 100) / 100;
  return excl + Math.round(excl * Number(line.vat_rate)) / 100;
}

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
  const queryClient = useQueryClient();
  const [invoice, setInvoice] = useState(opened);
  const [form, setForm] = useState<Form>(() => toForm(opened));
  const [templateTouched, setTemplateTouched] = useState(!!opened);
  const units = useAll<RentalUnit>("units");
  const templates = useAll<InvoiceTemplate>("invoice-templates");
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const setLine = (index: number, key: keyof Line, value: string) =>
    setForm((f) => ({
      ...f,
      lines: f.lines.map((line, i) => (i === index ? { ...line, [key]: value } : line)),
    }));

  // The unit's own template, else the default, until a template is picked by hand.
  const templateFor = (unitId: string) => {
    const list = templates.data ?? [];
    const mine = list.find((t) => t.rental_units.includes(Number(unitId)));
    return String((mine ?? list.find((t) => t.is_default))?.id ?? "");
  };
  const template = templateTouched || !templates.data ? form.template : templateFor(form.for);

  const save = useMutation({
    mutationFn: () => {
      const other = form.for === "other";
      const body = {
        kind: "custom",
        rental_unit: other ? null : Number(form.for),
        party_name: other ? form.party_name : "",
        party_email: other ? form.party_email : "",
        party_address: other ? form.party_address : "",
        template: template ? Number(template) : null,
        period: `${form.month}-01`,
        issued_on: form.issued_on,
        due_on: form.due_on || null,
        notes: form.notes,
        lines: form.lines.map((line) => ({ ...line, vat_rate: Number(line.vat_rate) })),
      };
      return api<Invoice>(invoice ? `/api/invoices/${invoice.id}/` : "/api/invoices/", {
        method: invoice ? "PATCH" : "POST",
        body: JSON.stringify(body),
      });
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      if (invoice) {
        toast.success(`Invoice ${saved.number} saved`);
        onClose();
      } else {
        // Stay open on the new invoice, so it can be downloaded or emailed straight away.
        toast.success(`Invoice ${saved.number} made`);
        setInvoice(saved);
      }
    },
  });
  const remove = useRemove("invoices", `Invoice ${invoice?.number ?? ""}`);
  const unpay = useUnpay(setInvoice);
  const paid = !!invoice?.paid_on;
  const total = form.lines.reduce((sum, line) => sum + lineTotal(line), 0);

  return (
    <CrudDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={invoice ? `Invoice ${invoice.number} for ${invoice.rental_unit_name}` : "New invoice"}
      description={
        paid
          ? "It's marked paid, so it can't change. Mark it unpaid first."
          : invoice
            ? "Changes show on its PDF straight away."
            : "For anything that isn't rent or a municipal bill: a deposit, a repair, a fee."
      }
      onSubmit={() => (paid ? onClose() : save.mutate())}
      saving={save.isPending}
      error={save.error?.message}
      onDelete={
        invoice && !paid ? () => remove.mutate(invoice.id, { onSuccess: onClose }) : undefined
      }
      deleteLabel={invoice ? `invoice ${invoice.number}` : undefined}
    >
      <fieldset disabled={paid} className="grid min-w-0 gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="For" htmlFor="ci-for">
            <NativeSelect
              id="ci-for"
              required
              value={form.for}
              onChange={(e) => set("for", e.target.value)}
            >
              <option value="" disabled>
                Choose…
              </option>
              {units.data?.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                  {unit.tenant_name ? ` · ${unit.tenant_name}` : ""}
                </option>
              ))}
              <option value="other">Someone else</option>
            </NativeSelect>
          </Field>
          <Field label="Invoice template" htmlFor="ci-template">
            <NativeSelect
              id="ci-template"
              value={template}
              onChange={(e) => {
                setTemplateTouched(true);
                set("template", e.target.value);
              }}
            >
              {templates.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.is_default && t.name !== "Default" ? " (default)" : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {form.for === "other" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="ci-name">
              <Input
                id="ci-name"
                required
                value={form.party_name}
                onChange={(e) => set("party_name", e.target.value)}
              />
            </Field>
            <Field label="Email (optional)" htmlFor="ci-email">
              <Input
                id="ci-email"
                type="email"
                value={form.party_email}
                onChange={(e) => set("party_email", e.target.value)}
              />
            </Field>
            <Field label="Address (optional)" htmlFor="ci-address" className="sm:col-span-2">
              <Textarea
                id="ci-address"
                rows={2}
                value={form.party_address}
                onChange={(e) => set("party_address", e.target.value)}
              />
            </Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Month" htmlFor="ci-month" className="col-span-2 sm:col-span-1">
            <Input
              id="ci-month"
              type="month"
              required
              value={form.month}
              onChange={(e) => set("month", e.target.value)}
            />
          </Field>
          <Field label="Invoice date" htmlFor="ci-issued">
            <Input
              id="ci-issued"
              type="date"
              required
              value={form.issued_on}
              onChange={(e) => set("issued_on", e.target.value)}
            />
          </Field>
          <Field label="Due" htmlFor="ci-due">
            <Input
              id="ci-due"
              type="date"
              value={form.due_on}
              onChange={(e) => set("due_on", e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-2">
          <span className="text-sm font-medium">Lines</span>
          {form.lines.map((line, index) => (
            <div
              key={index}
              className="grid grid-cols-[3.5rem_minmax(0,1fr)_6.5rem_auto] items-center gap-2 border-b pb-2 sm:grid-cols-[minmax(0,1fr)_3.5rem_5.5rem_6.5rem_auto] sm:border-0 sm:pb-0"
            >
              <Input
                aria-label={`Line ${index + 1} description`}
                placeholder="Description"
                required
                className="col-span-4 sm:col-span-1"
                value={line.description}
                onChange={(e) => setLine(index, "description", e.target.value)}
              />
              <Input
                aria-label={`Line ${index + 1} quantity`}
                type="number"
                inputMode="decimal"
                min="0.001"
                step="any"
                required
                value={line.quantity}
                onChange={(e) => setLine(index, "quantity", e.target.value)}
              />
              <Input
                aria-label={`Line ${index + 1} unit price`}
                placeholder="Price"
                type="number"
                inputMode="decimal"
                step="0.01"
                required
                value={line.unit_price}
                onChange={(e) => setLine(index, "unit_price", e.target.value)}
              />
              <NativeSelect
                aria-label={`Line ${index + 1} VAT`}
                value={line.vat_rate}
                onChange={(e) => setLine(index, "vat_rate", e.target.value)}
              >
                <option value="0">No VAT</option>
                <option value="15">15% VAT</option>
              </NativeSelect>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove line ${index + 1}`}
                disabled={form.lines.length === 1}
                onClick={() =>
                  set(
                    "lines",
                    form.lines.filter((_, i) => i !== index),
                  )
                }
              >
                <X />
              </Button>
            </div>
          ))}
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => set("lines", [...form.lines, blankLine()])}
            >
              <Plus /> Add line
            </Button>
            <span className="text-sm font-medium tabular-nums">Total {formatMoney(total)}</span>
          </div>
        </div>

        <Field label="Notes (optional)" htmlFor="ci-notes">
          <Input id="ci-notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </fieldset>

      {invoice && (
        <div className="flex flex-wrap items-center justify-end gap-1">
          <DownloadInvoiceButton invoice={invoice} label />
          <EmailInvoiceButton invoice={invoice} label />
          {paid && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={unpay.isPending}
              onClick={() => unpay.mutate(invoice)}
            >
              <Undo2 /> Mark unpaid
            </Button>
          )}
        </div>
      )}
    </CrudDialog>
  );
}
