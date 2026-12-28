import { ShieldCheck, ShieldOff } from "lucide-react";

import { cn } from "@/lib/utils";

import type { MfaOverview } from "./types";

export function MfaStatus({ mfa }: { mfa: MfaOverview }) {
  const Icon = mfa.enabled ? ShieldCheck : ShieldOff;
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4",
        mfa.enabled
          ? "border-emerald-600/30 bg-emerald-600/5"
          : "border-amber-500/40 bg-amber-500/5",
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 size-5 shrink-0",
          mfa.enabled
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-amber-600 dark:text-amber-400",
        )}
      />
      <div className="grid gap-0.5">
        <p className="font-medium">Two-factor sign-in is {mfa.enabled ? "on" : "off"}</p>
        <p className="text-sm text-muted-foreground">
          {mfa.enabled
            ? "Signing in asks for a code from your app or one of your keys after your password."
            : "Add an authenticator app or a security key below to turn it on."}
        </p>
      </div>
    </div>
  );
}
