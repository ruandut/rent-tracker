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

import { useRemoveCharge, useSaveCharge } from "./api";
import {
  CHARGE_CATEGORIES,
  type ChargeBody,
  type ChargeCategory,
  type ChargeForm,
  type MunicipalCharge,
} from "./types";

/** "Charged to" for the owner's own costs, which have no unit. */
const OWNER = "owner";

const toForm = (row?: MunicipalCharge): ChargeForm => ({
  rental_unit: row ? (row.rental_unit === null ? OWNER : String(row.rental_unit)) : "",
  category: row?.category ?? "rates_taxes",
  month: row ? row.period.slice(0, 7) : thisMonth(),
  amount: row ? String(row.amount) : "",
  description: row?.description ?? "",
  notes: row?.notes ?? "",
});

const toBody = ({ month, rental_unit, ...rest }: ChargeForm): ChargeBody => ({
  ...rest,
  rental_unit: rental_unit === OWNER ? null : Number(rental_unit),
  period: monthStart(month),
});

export const useChargeDialog = () => useCrudDialog<MunicipalCharge, ChargeForm>(toForm);

export function ChargeDialog({ dialog }: { dialog: ReturnType<typeof useChargeDialog> }) {
  const { form, set, editing } = dialog;
  const units = useAllUnits();
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveCharge()}
      remove={useRemoveCharge()}
      toBody={toBody}
      title={editing ? "Edit charge" : "Log charge"}
      description="Record what was billed. Log the payment itself under Expense tracking."
      deleteLabel="this charge"
    >
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          id="c-category"
          label="Category"
          value={form.category}
          onChange={(value) => set("category", value as ChargeCategory)}
        >
          <LabelOptions labels={CHARGE_CATEGORIES} />
        </SelectField>
        <TextField
          id="c-month"
          label="Month"
          type="month"
          required
          value={form.month}
          onChange={(value) => set("month", value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          id="c-unit"
          label="Charged to"
          required
          value={form.rental_unit}
          onChange={(value) => set("rental_unit", value)}
        >
          <ChooseOption />
          <RecordOptions rows={units.data} />
          <option value={OWNER}>Owner</option>
        </SelectField>
        <TextField
          id="c-amount"
          label="Amount (R)"
          type="number"
          step="0.01"
          min="0"
          required
          value={form.amount}
          onChange={(value) => set("amount", value)}
        />
      </div>
      <TextField
        id="c-description"
        label="Description"
        placeholder="Account number, bill reference…"
        value={form.description}
        onChange={(value) => set("description", value)}
      />
      <TextAreaField
        id="c-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
