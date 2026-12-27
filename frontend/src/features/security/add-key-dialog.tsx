import { useState } from "react";
import { toast } from "sonner";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useAddKey } from "./api";
import { PasswordField } from "./password-dialog";

export function AddKeyDialog({ onClose }: { onClose: (codes: string[] | null) => void }) {
  const add = useAddKey();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose(null)}
      title="Add a security key or passkey"
      description="Name it so you can tell your keys apart. Your browser then asks for the key."
      submit={add.isPending ? "Waiting for the key…" : "Add key"}
      pending={add.isPending}
      error={add.error?.message}
      onSubmit={() =>
        add.mutate(
          { name: name.trim(), password },
          {
            onSuccess: (res) => {
              toast.success("Key added");
              onClose(res.recovery_codes);
            },
          },
        )
      }
    >
      <TextField
        id="key-name"
        label="Name"
        hint="e.g. YubiKey, or My iPhone"
        value={name}
        maxLength={100}
        required
        onChange={setName}
      />
      <PasswordField value={password} onChange={setPassword} />
    </FormDialog>
  );
}
