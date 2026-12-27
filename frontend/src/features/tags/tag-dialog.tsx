import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { Field, TextField } from "@/components/form";
import { swatchClass, TAG_COLORS, TagPill } from "@/components/tag-pill";
import { cn } from "@/lib/utils";

import { useRemoveTag, useSaveTag } from "./api";
import type { Tag, TagForm } from "./types";

const toForm = (row?: Tag): TagForm => ({ name: row?.name ?? "", color: row?.color ?? "slate" });

export const useTagDialog = () => useCrudDialog<Tag, TagForm>(toForm);

export function TagDialog({ dialog }: { dialog: ReturnType<typeof useTagDialog> }) {
  const { form, set, editing } = dialog;
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveTag()}
      remove={useRemoveTag()}
      toBody={(form) => form}
      title={editing ? "Edit tag" : "Add tag"}
      description={
        editing?.is_system
          ? "This is a system tag: you can rename or recolour it, not delete it."
          : undefined
      }
      deleteLabel={editing ? `the "${editing.name}" tag` : undefined}
      canDelete={(row) => !row.is_system}
    >
      <TextField
        id="t-name"
        label="Name"
        required
        value={form.name}
        onChange={(value) => set("name", value)}
      />
      <Field label="Colour">
        <div className="flex flex-wrap gap-2">
          {Object.keys(TAG_COLORS).map((color) => (
            <button
              key={color}
              type="button"
              aria-label={color}
              aria-pressed={form.color === color}
              onClick={() => set("color", color)}
              className={cn(
                "size-7 rounded-full ring-offset-2 ring-offset-background transition",
                swatchClass(color),
                form.color === color && "ring-2 ring-ring",
              )}
            />
          ))}
        </div>
      </Field>
      <div className="text-sm text-muted-foreground">
        Preview: <TagPill name={form.name || "tag"} color={form.color} />
      </div>
    </RecordDialog>
  );
}
