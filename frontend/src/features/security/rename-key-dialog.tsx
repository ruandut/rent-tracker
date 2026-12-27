import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useRenameKey } from "./api";
import type { SecurityKey } from "./types";

export function RenameKeyDialog({
  securityKey,
  onClose,
}: {
  securityKey: SecurityKey;
  onClose: () => void;
}) {
  const rename = useRenameKey();
  const [name, setName] = useState(securityKey.name);
  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title="Rename key"
      submit="Save"
      pending={rename.isPending}
      error={rename.error?.message}
      onSubmit={() =>
        rename.mutate({ id: securityKey.id, name: name.trim() }, { onSuccess: onClose })
      }
    >
      <TextField
        id="rename-key"
        label="Name"
        value={name}
        maxLength={100}
        required
        onChange={setName}
      />
    </FormDialog>
  );
}
