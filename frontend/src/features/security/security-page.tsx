import { useState } from "react";

import { EmptyState, Page, TableSkeleton } from "@/components/page";

import { useMfa } from "./api";
import { AppCard } from "./app-card";
import { KeysCard } from "./keys-card";
import { MfaStatus } from "./mfa-status";
import { RecoveryCard } from "./recovery-card";
import { RecoveryCodesDialog } from "./recovery-codes-dialog";

/** Two-factor sign-in: an authenticator app, security keys or passkeys, and recovery codes. */
export function SecurityPage() {
  const mfa = useMfa();
  // Recovery codes are only ever in the response that made them, so they're shown right away.
  const [codes, setCodes] = useState<string[] | null>(null);
  const showCodes = (made: string[] | null | undefined) => made && setCodes(made);

  return (
    <Page description="Ask for a second step when signing in, so a password alone isn't enough.">
      {!mfa.data ? (
        mfa.error ? (
          <EmptyState title="Couldn't load this">{mfa.error.message}</EmptyState>
        ) : (
          <TableSkeleton rows={3} />
        )
      ) : (
        <div className="grid max-w-3xl gap-6">
          <MfaStatus mfa={mfa.data} />
          <AppCard mfa={mfa.data} onCodes={showCodes} />
          <KeysCard mfa={mfa.data} onCodes={showCodes} />
          {mfa.data.enabled && <RecoveryCard mfa={mfa.data} onCodes={showCodes} />}
        </div>
      )}
      <RecoveryCodesDialog codes={codes} onClose={() => setCodes(null)} />
    </Page>
  );
}
