import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { CrudDialog } from "@/components/crud-dialog";
import { Field, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, useRemove, useSave } from "@/lib/api";
import { formatDate, formatMonth, today } from "@/lib/format";
import type { DeliverySettings, Invoice, RentalUnit, RentSchedule } from "@/lib/types";

/** "25th", for the day-of-month picker. */
function ordinal(day: number) {
  const tens = day % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th");
  return `${day}${suffix}`;
}

export const issueDayLabel = (day: number) => (day === 0 ? "last day" : ordinal(day));

type Form = {
  amount: string;
  description: string;
  issue_day: string;
  due_days: string;
  starts_on: string;
  ends_on: string;
  combine_municipal: boolean;
  email_automatically: boolean;
  is_enabled: boolean;
};

const toForm = (row?: RentSchedule): Form => ({
  amount: row ? String(row.amount) : "",
  description: row?.description ?? "Rent",
  issue_day: String(row?.issue_day ?? 1),
  due_days: String(row?.due_days ?? 7),
  starts_on: row?.starts_on ?? `${today().slice(0, 7)}-01`,
  ends_on: row?.ends_on ?? "",
  combine_municipal: row?.combine_municipal ?? false,
  email_automatically: row?.email_automatically ?? false,
  is_enabled: row?.is_enabled ?? true,
});

/** A unit's monthly rent: how much, which day its invoice is made, and how it's sent. */
export function RentDialog({
  unit,
  schedule,
  onClose,
}: {
  unit: RentalUnit;
  schedule?: RentSchedule;
  onClose: () => void;
}) {
  const [form, setForm] = useState<Form>(() => toForm(schedule));
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const save = useSave<Record<string, unknown> & { id?: number }>("rent-schedules", "Rent");
  const remove = useRemove("rent-schedules", "Rent");
  const mail = useQuery({
    queryKey: ["notifications/settings"],
    queryFn: () => api<DeliverySettings>("/api/notifications/settings/"),
  });
  const mailReady = !!(mail.data?.smtp_host && mail.data?.from_email);
  const emailHint = !unit.tenant_email
    ? "Add the tenant's email to the unit first."
    : !mailReady
      ? "Set up email under Summaries first."
      : `Sent to ${unit.tenant_email}, with a copy to you.`;

  return (
    <CrudDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${unit.name}'s rent`}
      description={
        schedule?.next_issue_on
          ? `Next invoice: ${formatDate(schedule.next_issue_on)}. Changes apply from the next invoice.`
          : "An invoice is made each month on the day you choose. If that day has passed this month, saving makes this month's straight away. Earlier months can be invoiced here once it's saved."
      }
      onSubmit={() =>
        save.mutate(
          {
            id: schedule?.id,
            rental_unit: unit.id,
            ...form,
            ends_on: form.ends_on || null,
            issue_day: Number(form.issue_day),
            due_days: Number(form.due_days),
          },
          { onSuccess: onClose },
        )
      }
      saving={save.isPending}
      error={save.error?.message}
      onDelete={schedule ? () => remove.mutate(schedule.id, { onSuccess: onClose }) : undefined}
      deleteLabel={`${unit.name}'s rent (its invoices stay)`}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Rent per month" htmlFor="r-amount">
          <Input
            id="r-amount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            required
            value={form.amount}
            onChange={(e) => set("amount", e.target.value)}
          />
        </Field>
        <Field label="Invoice line" htmlFor="r-description">
          <Input
            id="r-description"
            required
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Make the invoice on the" htmlFor="r-day">
          <NativeSelect
            id="r-day"
            value={form.issue_day}
            onChange={(e) => set("issue_day", e.target.value)}
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
              <option key={day} value={day}>
                {ordinal(day)} of each month
              </option>
            ))}
            <option value={0}>Last day of each month</option>
          </NativeSelect>
        </Field>
        <Field label="Due after (days)" htmlFor="r-due">
          <Input
            id="r-due"
            type="number"
            min="0"
            max="120"
            required
            value={form.due_days}
            onChange={(e) => set("due_days", e.target.value)}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From" htmlFor="r-start">
          <Input
            id="r-start"
            type="date"
            required
            value={form.starts_on}
            onChange={(e) => set("starts_on", e.target.value)}
          />
        </Field>
        <Field label="Until (optional)" htmlFor="r-end">
          <Input
            id="r-end"
            type="date"
            value={form.ends_on}
            onChange={(e) => set("ends_on", e.target.value)}
          />
        </Field>
      </div>
      <Field label="Municipal charges" htmlFor="r-combine">
        <NativeSelect
          id="r-combine"
          value={form.combine_municipal ? "combine" : "separate"}
          onChange={(e) => set("combine_municipal", e.target.value === "combine")}
        >
          <option value="separate">Their own invoice, when the bill is saved</option>
          <option value="combine">Added to the next rent invoice</option>
        </NativeSelect>
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          checked={form.email_automatically}
          disabled={!form.email_automatically && (!unit.tenant_email || !mailReady)}
          onChange={(e) => set("email_automatically", e.target.checked)}
        />
        <span className="grid">
          Email each invoice to the tenant automatically
          <span className="text-xs text-muted-foreground">{emailHint}</span>
        </span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={form.is_enabled}
          onChange={(e) => set("is_enabled", e.target.checked)}
        />
        Make invoices (untick to pause)
      </label>
      {schedule && schedule.past_months.length > 0 && <PastMonth schedule={schedule} />}
    </CrudDialog>
  );
}

/** Makes the rent invoice for an earlier month the worker never invoiced, on its own. */
function PastMonth({ schedule }: { schedule: RentSchedule }) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState("");
  const month = schedule.past_months.includes(picked) ? picked : schedule.past_months[0];
  const make = useMutation({
    mutationFn: () =>
      api<Invoice>(`/api/rent-schedules/${schedule.id}/invoice-month/`, {
        method: "POST",
        body: JSON.stringify({ period: month }),
      }),
    onSuccess: (invoice) => {
      toast.success(`Invoice ${invoice.number} made for ${formatMonth(invoice.period)}`);
      void queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <div className="grid gap-2 border-t pt-4">
      <Field label="Invoice a past month" htmlFor="r-past">
        <div className="flex gap-2">
          <NativeSelect
            id="r-past"
            className="min-w-0 flex-1"
            value={month}
            onChange={(e) => setPicked(e.target.value)}
          >
            {schedule.past_months.map((period) => (
              <option key={period} value={period}>
                {formatMonth(period)}
              </option>
            ))}
          </NativeSelect>
          <Button
            type="button"
            variant="outline"
            disabled={make.isPending}
            onClick={() => make.mutate()}
          >
            {make.isPending ? "Making…" : "Make invoice"}
          </Button>
        </div>
      </Field>
      <p className="text-xs text-muted-foreground">
        Earlier months with no rent invoice yet. It's dated on that month's invoice day, with the
        rent alone, and isn't emailed. Mark it paid on the Invoices page.
      </p>
    </div>
  );
}
