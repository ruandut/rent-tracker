import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useRenameRealm } from "./api";
import type { Realm } from "./types";

export function RenameRealmDialog({ realm, onClose }: { realm: Realm; onClose: () => void }) {
  const [name, setName] = useState(realm.name);
  const rename = useRenameRealm(realm.id);
  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title="Rename realm"
      submit={rename.isPending ? "Saving…" : "Save"}
      pending={rename.isPending}
      error={rename.error?.message}
      onSubmit={() => rename.mutate(name, { onSuccess: onClose })}
    >
      <TextField id="realm-rename" label="Name" required value={name} onChange={setName} />
    </FormDialog>
  );
}
