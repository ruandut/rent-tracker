import { Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import type { Saving } from "@/lib/queries";

/** The add/edit dialog: a form, Save, and (when there's something to delete) Delete. */
export function CrudDialog({
  open,
  onOpenChange,
  title,
  description,
  onSubmit,
  saving,
  error,
  onDelete,
  deleteLabel = "this item",
  children,
}: {
  open?: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  onSubmit: () => void;
  saving: boolean;
  error?: string | null;
  onDelete?: () => void;
  deleteLabel?: string;
  children: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        className="sm:max-w-lg"
        title={title}
        description={description}
        submit={saving ? "Saving…" : "Save"}
        pending={saving}
        error={error}
        onSubmit={onSubmit}
        footer={
          onDelete ? (
            <Button type="button" variant="destructive" onClick={() => setConfirming(true)}>
              <Trash2 /> Delete
            </Button>
          ) : (
            <span />
          )
        }
      >
        {children}
      </FormDialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${deleteLabel}?`}
        action="Delete"
        onConfirm={() => {
          onDelete?.();
          onOpenChange(false);
        }}
      >
        This can't be undone.
      </ConfirmDialog>
    </>
  );
}

/**
 * Dialog state for a screen that adds and edits records: which record is open (null = new) and
 * its form values. `toForm` turns a record (or nothing) into the editable form shape.
 */
export function useCrudDialog<Row extends { id: number }, Form>(toForm: (row?: Row) => Form) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Form>(() => toForm());
  return {
    open,
    setOpen,
    editing,
    form,
    set: <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value })),
    openNew: (overrides: Partial<Form> = {}) => {
      setEditing(null);
      setForm({ ...toForm(), ...overrides });
      setOpen(true);
    },
    openEdit: (row: Row) => {
      setEditing(row);
      setForm(toForm(row));
      setOpen(true);
    },
  };
}

export type CrudDialogState<Row extends { id: number }, Form> = ReturnType<
  typeof useCrudDialog<Row, Form>
>;

type SaveMutation<Body> = {
  mutate: (body: Saving<Body>, options: { onSuccess: () => void }) => void;
  isPending: boolean;
  error: Error | null;
  reset: () => void;
};

/** The dialog for `useCrudDialog`, wired to the hooks that save and delete its record. */
export function RecordDialog<Row extends { id: number }, Form, Body>({
  dialog,
  save,
  remove,
  toBody,
  title,
  description,
  canDelete = () => true,
  deleteLabel,
  children,
}: {
  dialog: CrudDialogState<Row, Form>;
  save: SaveMutation<Body>;
  remove: { mutate: (id: number) => void };
  /** What the API takes, from the form. */
  toBody: (form: Form) => Body;
  title: string;
  description?: string;
  canDelete?: (row: Row) => boolean;
  deleteLabel?: string;
  children: ReactNode;
}) {
  const { editing } = dialog;
  return (
    <CrudDialog
      open={dialog.open}
      onOpenChange={(open) => {
        dialog.setOpen(open);
        if (!open) save.reset();
      }}
      title={title}
      description={description}
      onSubmit={() =>
        save.mutate(
          { ...toBody(dialog.form), id: editing?.id },
          { onSuccess: () => dialog.setOpen(false) },
        )
      }
      saving={save.isPending}
      error={save.error?.message}
      onDelete={editing && canDelete(editing) ? () => remove.mutate(editing.id) : undefined}
      deleteLabel={deleteLabel}
    >
      {children}
    </CrudDialog>
  );
}
