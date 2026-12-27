import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useState } from "react";

import { TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { getCredential, keyError, webauthnAvailable } from "@/lib/webauthn";

import { finishLogin, loginKeyOptions, type SecondStep, SecondStepError } from "./api";

/** The code from an authenticator app, a recovery code, or a security key. */
export function SecondStepForm({
  step,
  onDone,
  onStartOver,
}: {
  step: SecondStep;
  onDone: () => void;
  onStartOver: (message: string | null) => void;
}) {
  const [code, setCode] = useState("");
  const hasApp = step.methods.includes("totp");
  const canUseKey = step.methods.includes("webauthn") && webauthnAvailable();
  const finish = useMutation({
    mutationFn: async (proof: "code" | "key") => {
      if (proof === "code") return finishLogin(step.mfaToken, { code });
      let credential: object;
      try {
        credential = await getCredential(await loginKeyOptions(step.mfaToken));
      } catch (error) {
        if (error instanceof SecondStepError) throw error;
        throw new Error(keyError(error));
      }
      return finishLogin(step.mfaToken, { credential });
    },
    onSuccess: onDone,
    onError: (error) => {
      // The password step has to be done again; a lockout is told there too.
      if (error instanceof SecondStepError && error.code === "expired") onStartOver(error.message);
    },
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) finish.mutate("code");
      }}
    >
      {canUseKey && (
        <>
          <Button type="button" disabled={finish.isPending} onClick={() => finish.mutate("key")}>
            <KeyRound /> Use a security key or passkey
          </Button>
          <p className="text-center text-xs text-muted-foreground">or enter a code</p>
        </>
      )}
      <TextField
        id="code"
        label={hasApp ? "Authentication code" : "Recovery code"}
        hint={
          hasApp
            ? "The 6-digit code from your authenticator app, or one of your recovery codes."
            : step.methods.includes("webauthn") && !canUseKey
              ? "Security keys only work on this site's https address. Use a recovery code here."
              : "One of the recovery codes you saved."
        }
        autoComplete="one-time-code"
        inputMode={hasApp ? "numeric" : "text"}
        autoFocus={!canUseKey}
        value={code}
        onChange={setCode}
      />
      {finish.error && <p className="text-sm text-destructive">{finish.error.message}</p>}
      <Button
        type="submit"
        variant={canUseKey ? "outline" : "default"}
        disabled={finish.isPending || !code.trim()}
      >
        {finish.isPending ? "Checking…" : "Verify"}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => onStartOver(null)}>
        Back to sign in
      </Button>
    </form>
  );
}
