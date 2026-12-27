import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useNewRecoveryCodes } from "./api";
import { PasswordDialog } from "./password-dialog";
import { SecurityCard } from "./security-card";
import type { MfaOverview } from "./types";

export function RecoveryCard({
  mfa,
  onCodes,
}: {
  mfa: MfaOverview;
  onCodes: (codes: string[] | null) => void;
}) {
  const [renewing, setRenewing] = useState(false);
  const renew = useNewRecoveryCodes();
  const left = mfa.recovery_codes?.left ?? 0;
  return (
    <SecurityCard
      icon={<RefreshCw className="size-4" />}
      title="Recovery codes"
      description="Each works once, to sign in without your app or keys. Keep them somewhere safe."
      action={
        <Button variant="outline" size="sm" onClick={() => setRenewing(true)}>
          <RefreshCw /> New codes
        </Button>
      }
    >
      <p className={cn("text-sm", left <= 2 ? "text-destructive" : "text-muted-foreground")}>
        {left} of {mfa.recovery_codes?.total ?? 10} left.
        {left <= 2 && " Make new ones before you run out."}
      </p>
      <PasswordDialog
        open={renewing}
        onOpenChange={setRenewing}
        title="Make new recovery codes?"
        description="Your old codes stop working, used or not."
        confirm="Make new codes"
        mutation={renew}
        onConfirm={async (password) => onCodes((await renew.mutateAsync(password)).recovery_codes)}
      />
    </SecurityCard>
  );
}
