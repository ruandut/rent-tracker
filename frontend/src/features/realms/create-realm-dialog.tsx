import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useCreateRealm } from "./api";

export function CreateRealmDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const create = useCreateRealm();
  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title="New realm"
      description="It starts empty, with the George municipal template and a maintenance tag. You'll be its admin."
      submit={create.isPending ? "Saving…" : "Save"}
      pending={create.isPending}
      error={create.error?.message}
      onSubmit={() =>
        create.mutate(name, {
          onSuccess: () => {
            onClose();
            void navigate({ to: "/" });
          },
        })
      }
    >
      <TextField
        id="realm-name"
        label="Name"
        required
        placeholder="Beach house, Mom's flats…"
        value={name}
        onChange={setName}
      />
    </FormDialog>
  );
}
