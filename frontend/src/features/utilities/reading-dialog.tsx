import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import {
  ChooseOption,
  LabelOptions,
  RecordOptions,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/form";
import { useAllUnits } from "@/features/units/api";
import { monthStart, thisMonth } from "@/lib/format";

import { useRemoveReading, useSaveReading } from "./api";
import {
  type ReadingBody,
  type ReadingForm,
  UTILITY_KINDS,
  UTILITY_UNITS,
  type UtilityKind,
  type UtilityReading,
} from "./types";

const toForm = (row?: UtilityReading): ReadingForm => ({
  rental_unit: row ? String(row.rental_unit) : "",
  kind: row?.kind ?? "water",
  month: row ? row.period.slice(0, 7) : thisMonth(),
  meter_reading: row?.meter_reading != null ? String(row.meter_reading) : "",
  usage: row?.usage != null ? String(row.usage) : "",
  cost: row?.cost != null ? String(row.cost) : "",
  notes: row?.notes ?? "",
});

const toBody = ({ month, ...form }: ReadingForm): ReadingBody => ({
  ...form,
  rental_unit: Number(form.rental_unit),
  period: monthStart(month),
  meter_reading: form.meter_reading || null,
  cost: form.cost || null,
});

export const useReadingDialog = () => useCrudDialog<UtilityReading, ReadingForm>(toForm);

export function ReadingDialog({ dialog }: { dialog: ReturnType<typeof useReadingDialog> }) {
  const { form, set, editing } = dialog;
  const units = useAllUnits();
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveReading()}
      remove={useRemoveReading()}
      toBody={toBody}
      title={editing ? "Edit reading" : "Log reading"}
      description="One reading per unit, per utility, per month. The bill payment itself is logged under Expense tracking."
      deleteLabel="this reading"
    >
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          id="r-kind"
          label="Utility"
          value={form.kind}
          onChange={(value) => set("kind", value as UtilityKind)}
        >
          <LabelOptions labels={UTILITY_KINDS} />
        </SelectField>
        <TextField
          id="r-month"
          label="Month"
          type="month"
          required
          value={form.month}
          onChange={(value) => set("month", value)}
        />
      </div>
      <SelectField
        id="r-unit"
        label="Rental unit"
        required
        value={form.rental_unit}
        onChange={(value) => set("rental_unit", value)}
      >
        <ChooseOption />
        <RecordOptions rows={units.data} />
      </SelectField>
      <div className="grid grid-cols-3 gap-3">
        <TextField
          id="r-usage"
          label={`Usage (${UTILITY_UNITS[form.kind]})`}
          type="number"
          step="0.01"
          min="0"
          required
          value={form.usage}
          onChange={(value) => set("usage", value)}
        />
        <TextField
          id="r-cost"
          label="Cost (R)"
          type="number"
          step="0.01"
          min="0"
          value={form.cost}
          onChange={(value) => set("cost", value)}
        />
        <TextField
          id="r-meter"
          label="Meter reading"
          type="number"
          step="0.01"
          value={form.meter_reading}
          onChange={(value) => set("meter_reading", value)}
        />
      </div>
      <TextAreaField
        id="r-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
