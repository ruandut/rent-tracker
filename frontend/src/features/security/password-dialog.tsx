import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

export function PasswordField({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <TextField
      id="confirm-password"
      label="Your password"
      hint="To confirm it's you."
      type="password"
      autoComplete="current-password"
      value={value}
      required
      onChange={onChange}
    />
  );
}

/** Changes to 2FA, other than renaming a key, take the password. */
export function PasswordDialog({
  open,
  onOpenChange,
  title,
  description,
  confirm,
  destructive,
  mutation,
  onConfirm,
  done,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirm: string;
  destructive?: boolean;
  mutation: { isPending: boolean; error: Error | null; reset: () => void };
  onConfirm: (password: string) => Promise<unknown>;
  done?: () => void;
}) {
  const [password, setPassword] = useState("");
  const change = (value: boolean) => {
    if (!value) {
      setPassword("");
      mutation.reset();
    }
    onOpenChange(value);
  };
  return (
    <FormDialog
      open={open}
      onOpenChange={change}
      title={title}
      description={description}
      submit={confirm}
      pending={mutation.isPending}
      error={mutation.error?.message}
      destructive={destructive}
      onSubmit={() =>
        void onConfirm(password)
          .then(() => {
            done?.();
            change(false);
          })
          .catch(() => {})
      }
    >
      <PasswordField value={password} onChange={setPassword} />
    </FormDialog>
  );
}
