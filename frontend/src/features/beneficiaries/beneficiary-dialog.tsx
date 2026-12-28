import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { TextAreaField, TextField } from "@/components/form";

import { useRemoveBeneficiary, useSaveBeneficiary } from "./api";
import type { Beneficiary, BeneficiaryForm } from "./types";

const toForm = (row?: Beneficiary): BeneficiaryForm => ({
  name: row?.name ?? "",
  relationship: row?.relationship ?? "",
  notes: row?.notes ?? "",
});

export const useBeneficiaryDialog = () => useCrudDialog<Beneficiary, BeneficiaryForm>(toForm);

export function BeneficiaryDialog({ dialog }: { dialog: ReturnType<typeof useBeneficiaryDialog> }) {
  const { form, set, editing } = dialog;
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveBeneficiary()}
      remove={useRemoveBeneficiary()}
      toBody={(form) => form}
      title={editing ? "Edit beneficiary" : "Add beneficiary"}
      description={
        editing ? "Deleting keeps their transactions, just without a beneficiary." : undefined
      }
      deleteLabel={editing?.name}
    >
      <TextField
        id="b-name"
        label="Name"
        required
        value={form.name}
        onChange={(value) => set("name", value)}
      />
      <TextField
        id="b-rel"
        label="Relationship"
        placeholder="Spouse, contractor, agent…"
        value={form.relationship}
        onChange={(value) => set("relationship", value)}
      />
      <TextAreaField
        id="b-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
