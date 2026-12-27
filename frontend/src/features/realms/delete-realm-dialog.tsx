import { Trash2 } from "lucide-react";
import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useDeleteRealm } from "./api";
import type { Realm } from "./types";
import { useGone } from "./use-gone";

export function DeleteRealmDialog({ realm, onClose }: { realm: Realm; onClose: () => void }) {
  const [confirm, setConfirm] = useState("");
  const remove = useDeleteRealm(realm);
  const gone = useGone(realm);
  return (
    <FormDialog
      destructive
      onOpenChange={(open) => !open && onClose()}
      title={`Delete ${realm.name}?`}
      description="This permanently deletes the realm and everything in it, for every member. It can't be undone."
      submit={
        <>
          <Trash2 /> Delete forever
        </>
      }
      pending={remove.isPending}
      disabled={confirm.trim() !== realm.name}
      error={remove.error?.message}
      onSubmit={() => remove.mutate(confirm, { onSuccess: gone })}
    >
      <TextField
        id="confirm-delete"
        label={`Type "${realm.name}" to confirm`}
        autoComplete="off"
        value={confirm}
        onChange={setConfirm}
      />
    </FormDialog>
  );
}
