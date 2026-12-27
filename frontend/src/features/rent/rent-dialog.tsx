import { CrudDialog } from "@/components/crud-dialog";
import { CheckField, SelectField, TextField } from "@/components/form";
import { useCanEmail } from "@/features/summaries/api";
import type { RentalUnit } from "@/features/units/types";
import { formatDate, monthStart, thisMonth } from "@/lib/format";
import { useForm } from "@/lib/use-form";

import { useRemoveRentSchedule, useSaveRentSchedule } from "./api";
import { ordinal } from "./issue-day";
import { PastMonth } from "./past-month";
import type { RentForm, RentSchedule } from "./types";

const toForm = (row?: RentSchedule): RentForm => ({
  amount: row ? String(row.amount) : "",
  description: row?.description ?? "Rent",
  issue_day: String(row?.issue_day ?? 1),
  due_days: String(row?.due_days ?? 7),
  starts_on: row?.starts_on ?? monthStart(thisMonth()),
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
  const { form, set } = useForm(() => toForm(schedule));
  const save = useSaveRentSchedule();
  const remove = useRemoveRentSchedule();
  const canEmail = useCanEmail();
  const emailHint = !unit.tenant_email
    ? "Add the tenant's email to the unit first."
    : !canEmail
      ? "Set up email under Summaries first."
      : `Sent to ${unit.tenant_email}, with a copy to you.`;

  return (
    <CrudDialog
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
        <TextField
          id="r-amount"
          label="Rent per month"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          required
          value={form.amount}
          onChange={(value) => set("amount", value)}
        />
        <TextField
          id="r-description"
          label="Invoice line"
          required
          value={form.description}
          onChange={(value) => set("description", value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          id="r-day"
          label="Make the invoice on the"
          value={form.issue_day}
          onChange={(value) => set("issue_day", value)}
        >
          {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
            <option key={day} value={day}>
              {ordinal(day)} of each month
            </option>
          ))}
          <option value={0}>Last day of each month</option>
        </SelectField>
        <TextField
          id="r-due"
          label="Due after (days)"
          type="number"
          min="0"
          max="120"
          required
          value={form.due_days}
          onChange={(value) => set("due_days", value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          id="r-start"
          label="From"
          type="date"
          required
          value={form.starts_on}
          onChange={(value) => set("starts_on", value)}
        />
        <TextField
          id="r-end"
          label="Until (optional)"
          type="date"
          value={form.ends_on}
          onChange={(value) => set("ends_on", value)}
        />
      </div>
      <SelectField
        id="r-combine"
        label="Municipal charges"
        value={form.combine_municipal ? "combine" : "separate"}
        onChange={(value) => set("combine_municipal", value === "combine")}
      >
        <option value="separate">Their own invoice, when the bill is saved</option>
        <option value="combine">Added to the next rent invoice</option>
      </SelectField>
      <CheckField
        label="Email each invoice to the tenant automatically"
        hint={emailHint}
        checked={form.email_automatically}
        disabled={!form.email_automatically && (!unit.tenant_email || !canEmail)}
        onChange={(value) => set("email_automatically", value)}
      />
      <CheckField
        label="Make invoices (untick to pause)"
        checked={form.is_enabled}
        onChange={(value) => set("is_enabled", value)}
      />
      {schedule && schedule.past_months.length > 0 && <PastMonth schedule={schedule} />}
    </CrudDialog>
  );
}
