import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import {
  CheckField,
  ChooseOption,
  LabelOptions,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/form";
import { useAllUnits } from "@/features/units/api";
import { UTILITY_KINDS, type UtilityKind } from "@/features/utilities/types";

import { useRemoveMeter, useSaveMeter } from "./api";
import type { Meter, MeterBody, MeterForm } from "./types";

const toForm = (row?: Meter): MeterForm => ({
  kind: row?.kind ?? "water",
  number: row?.number ?? "",
  rental_unit: row ? String(row.rental_unit) : "",
  prepaid: row?.prepaid ?? false,
  connection: row?.connection ?? "",
  tariff: row?.tariff ?? "",
  notes: row?.notes ?? "",
});

const toBody = (form: MeterForm): MeterBody => ({ ...form, rental_unit: Number(form.rental_unit) });

export const useMeterDialog = () => useCrudDialog<Meter, MeterForm>(toForm);

export function MeterDialog({ dialog }: { dialog: ReturnType<typeof useMeterDialog> }) {
  const { form, set, editing } = dialog;
  const units = useAllUnits();
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveMeter()}
      remove={useRemoveMeter()}
      toBody={toBody}
      title={editing ? "Edit meter" : "Add meter"}
      description={editing ? "Bills already logged keep the unit they were split to." : undefined}
      deleteLabel={editing ? `meter ${editing.number}` : undefined}
    >
      <TextField
        id="m-number"
        label="Meter number"
        required
        value={form.number}
        onChange={(value) => set("number", value.trim())}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          id="m-kind"
          label="Kind"
          value={form.kind}
          onChange={(value) => set("kind", value as UtilityKind)}
        >
          <LabelOptions labels={UTILITY_KINDS} />
        </SelectField>
        <SelectField
          id="m-unit"
          label="Rental unit"
          required
          value={form.rental_unit}
          onChange={(value) => set("rental_unit", value)}
        >
          <ChooseOption />
          {units.data
            ?.filter((unit) => unit.is_active || String(unit.id) === form.rental_unit)
            .map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
        </SelectField>
        <TextField
          id="m-connection"
          label="Connection size"
          placeholder="20 Amps"
          value={form.connection}
          onChange={(value) => set("connection", value)}
        />
        <TextField
          id="m-tariff"
          label="Tariff"
          value={form.tariff}
          onChange={(value) => set("tariff", value)}
        />
      </div>
      <CheckField
        label="Prepaid"
        checked={form.prepaid}
        onChange={(value) => set("prepaid", value)}
      />
      <TextAreaField
        id="m-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
