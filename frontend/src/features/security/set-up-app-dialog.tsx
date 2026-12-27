import { useState } from "react";
import { toast } from "sonner";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useActivateApp, useStartApp } from "./api";
import { PasswordField } from "./password-dialog";

export function SetUpAppDialog({ onClose }: { onClose: (codes: string[] | null) => void }) {
  const start = useStartApp();
  const activate = useActivateApp();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const setup = start.data;

  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose(null)}
      title="Set up an authenticator app"
      description="Scan the QR code with your app, then enter the code it shows."
      submit="Turn on"
      pending={activate.isPending}
      error={(start.error ?? activate.error)?.message}
      onSubmit={() =>
        activate.mutate(
          { code: code.replaceAll(" ", ""), password },
          {
            onSuccess: (res) => {
              toast.success("Authenticator app added");
              onClose(res.recovery_codes);
            },
          },
        )
      }
    >
      <div className="grid justify-items-center gap-2">
        {setup ? (
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.svg)}`}
            alt="QR code for your authenticator app"
            className="size-44 rounded-lg bg-white p-2"
          />
        ) : (
          <div className="size-44 animate-pulse rounded-lg bg-muted" />
        )}
        {setup && (
          <div className="grid w-full gap-1 text-center">
            <p className="text-xs text-muted-foreground">Can't scan it? Enter this key instead:</p>
            <code className="rounded-md bg-muted px-2 py-1 font-mono text-xs break-all select-all">
              {setup.secret.match(/.{1,4}/g)?.join(" ")}
            </code>
          </div>
        )}
      </div>
      <TextField
        id="totp-code"
        label="Code from the app"
        autoComplete="one-time-code"
        inputMode="numeric"
        value={code}
        required
        onChange={setCode}
      />
      <PasswordField value={password} onChange={setPassword} />
    </FormDialog>
  );
}
