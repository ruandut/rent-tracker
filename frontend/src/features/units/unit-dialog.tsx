import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { CheckField, TextAreaField, TextField } from "@/components/form";

import { useRemoveUnit, useSaveUnit } from "./api";
import type { RentalUnit, UnitForm } from "./types";

const toForm = (row?: RentalUnit): UnitForm => ({
  name: row?.name ?? "",
  address: row?.address ?? "",
  tenant_name: row?.tenant_name ?? "",
  tenant_email: row?.tenant_email ?? "",
  notes: row?.notes ?? "",
  is_active: row?.is_active ?? true,
});

export const useUnitDialog = () => useCrudDialog<RentalUnit, UnitForm>(toForm);

export function UnitDialog({ dialog }: { dialog: ReturnType<typeof useUnitDialog> }) {
  const { form, set, editing } = dialog;
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveUnit()}
      remove={useRemoveUnit()}
      toBody={(form) => form}
      title={editing ? "Edit rental unit" : "Add rental unit"}
      description={
        editing
          ? "Deleting a unit also deletes its utility readings and charges; transactions are kept."
          : undefined
      }
      deleteLabel={editing?.name}
    >
      <TextField
        id="u-name"
        label="Name"
        required
        value={form.name}
        onChange={(value) => set("name", value)}
      />
      <TextField
        id="u-address"
        label="Address"
        value={form.address}
        onChange={(value) => set("address", value)}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          id="u-tenant"
          label="Tenant"
          placeholder="Who invoices go to"
          value={form.tenant_name}
          onChange={(value) => set("tenant_name", value)}
        />
        <TextField
          id="u-tenant-email"
          label="Tenant's email"
          type="email"
          value={form.tenant_email}
          onChange={(value) => set("tenant_email", value)}
        />
      </div>
      <CheckField
        label="Active"
        checked={form.is_active}
        onChange={(value) => set("is_active", value)}
      />
      <TextAreaField
        id="u-notes"
        label="Notes"
        value={form.notes}
        onChange={(value) => set("notes", value)}
      />
    </RecordDialog>
  );
}
