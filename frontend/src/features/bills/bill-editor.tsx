import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, PanelRightClose, PanelRightOpen } from "lucide-react";
import { type FormEvent, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, TextAreaField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useRemoveBill, useSaveBill } from "./api";
import { type BillForm, findGap, looseShare, OWNER, toPayload } from "./bill-form";
import { BillInvoices } from "./bill-invoices";
import { BillPayments } from "./bill-payments";
import { BillSection } from "./bill-section";
import { BillSource } from "./bill-source";
import { BillTotals } from "./bill-totals";
import { FieldInput } from "./field-input";
import { PdfReport } from "./pdf-report";
import type { Bill, BillLayout } from "./types";
import { UnitTabs } from "./unit-tabs";
import { useBillForm } from "./use-bill-form";
import { useBillPdf } from "./use-bill-pdf";

/**
 * Typing a bill in, or changing one: its details, each unit's lines, and beside them the bill
 * itself. A PDF fills the form in; nothing is saved until Save.
 */
export function BillEditor({
  bill,
  layout,
  templateId,
  initial,
}: {
  bill?: Bill;
  layout: BillLayout;
  templateId?: number;
  initial: BillForm;
}) {
  const state = useBillForm(initial, layout);
  const { form, set, active } = state;
  const [sourceOpen, setSourceOpen] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const navigate = useNavigate();
  const save = useSaveBill(bill?.id);
  const remove = useRemoveBill();
  const pdf = useBillPdf({
    // A bill keeps its own layout, but reading a PDF needs the template it was logged on.
    template: templateId ?? bill?.template ?? undefined,
    isNew: !bill,
    onRead: (found) => {
      state.fill(found);
      setProblem(null);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const gap = findGap(form, layout, state.nameOf);
    setProblem(gap && gap.message);
    if (gap) {
      state.open(gap.unit);
      return;
    }
    save.mutate(
      { body: toPayload(form, layout, bill ? undefined : templateId), file: pdf.file },
      {
        onSuccess: (saved) => {
          pdf.choose(null);
          if (!bill)
            void navigate({
              to: "/bills/$billId",
              params: { billId: String(saved.id) },
              replace: true,
            });
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="mx-auto grid w-full max-w-[110rem] gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/bills">
              <ArrowLeft /> Municipal bills
            </Link>
          </Button>
          <span className="truncate text-sm text-muted-foreground">{layout.name}</span>
        </div>
        <Button type="button" variant="outline" onClick={() => setSourceOpen((open) => !open)}>
          {sourceOpen ? <PanelRightClose /> : <PanelRightOpen />}
          {sourceOpen ? "Hide bill" : "Show bill"}
        </Button>
      </div>

      <div
        className={cn(
          "grid items-start gap-4",
          sourceOpen && "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
        )}
      >
        <div className="order-2 grid min-w-0 gap-4 xl:order-1">
          {pdf.reading && (
            <p className="rounded-xl border p-4 text-sm text-muted-foreground">Reading the PDF…</p>
          )}
          {pdf.report && (
            <PdfReport
              file={pdf.report.file}
              draft={pdf.report.found}
              unitName={
                form.units.filter((unit) => unit.rental_unit !== OWNER).length > 1 &&
                looseShare(pdf.report.found)
                  ? state.nameOf(active)
                  : null
              }
              onLinked={pdf.linkMeters}
              onDismiss={pdf.dismiss}
            />
          )}
          {bill && <BillInvoices bill={bill} />}
          {bill && <BillPayments bill={bill} />}

          <section className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              id="b-month"
              label="Bill month"
              type="month"
              required
              value={form.month}
              onChange={(value) => set("month", value)}
            />
            {layout.bill_fields.map((field) => (
              <Field key={field.key} label={field.label} htmlFor={`b-${field.key}`}>
                <FieldInput
                  id={`b-${field.key}`}
                  field={field}
                  value={form.values[field.key] ?? ""}
                  onChange={(value) => state.setValue(field.key, value)}
                />
              </Field>
            ))}
          </section>

          <p className="text-sm text-muted-foreground">
            Paste amounts as the bill prints them. Brackets, such as (R 144.33), mean a credit.
          </p>

          <UnitTabs state={state} />
          {layout.sections.map((section) => (
            <BillSection
              key={section.key}
              section={section}
              lines={active.lines.filter((line) => line.section === section.key)}
              onAdd={(label, type) => state.addLine(section.key, label, type)}
              onChange={state.changeLine}
              onRemove={state.removeLine}
            />
          ))}

          <TextAreaField
            id="b-notes"
            label="Notes"
            value={form.notes}
            onChange={(value) => set("notes", value)}
          />
        </div>

        {sourceOpen && (
          <div className="order-1 min-w-0 xl:sticky xl:top-16 xl:order-2">
            <BillSource
              bill={bill}
              rawText={form.raw_text}
              onRawText={(value) => set("raw_text", value)}
              file={pdf.file}
              onFile={pdf.choose}
              onRead={pdf.read}
              reading={pdf.reading}
            />
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background px-4 py-3 md:-mx-6 md:px-6">
        <div className="text-sm">
          <BillTotals form={form} />
          {(problem ?? save.error) && (
            <p className="text-destructive">{problem ?? save.error?.message}</p>
          )}
        </div>
        <div className="flex gap-2">
          {bill && (
            <Button type="button" variant="destructive" onClick={() => setDeleting(true)}>
              Delete
            </Button>
          )}
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save bill"}
          </Button>
        </div>
      </div>

      {bill && (
        <ConfirmDialog
          open={deleting}
          onOpenChange={setDeleting}
          title="Delete this bill?"
          action="Delete"
          onConfirm={() =>
            remove.mutate(bill.id, { onSuccess: () => void navigate({ to: "/bills" }) })
          }
        >
          Every unit's lines, the file, and the rows it created under Water & electricity and Rates
          & taxes all go too. This can't be undone.
        </ConfirmDialog>
      )}
    </form>
  );
}
