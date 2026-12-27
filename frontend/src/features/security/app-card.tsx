import { Plus, Smartphone, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

import { useRemoveApp } from "./api";
import { isLast, offWarning, used } from "./last-factor";
import { PasswordDialog } from "./password-dialog";
import { SecurityCard } from "./security-card";
import { SetUpAppDialog } from "./set-up-app-dialog";
import type { MfaOverview } from "./types";

export function AppCard({
  mfa,
  onCodes,
}: {
  mfa: MfaOverview;
  onCodes: (codes: string[] | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = useRemoveApp();

  return (
    <SecurityCard
      icon={<Smartphone className="size-4" />}
      title="Authenticator app"
      description="A 6-digit code from an app such as Google Authenticator, 1Password or Authy."
      action={
        mfa.totp ? (
          <Button variant="outline" size="sm" onClick={() => setRemoving(true)}>
            <Trash2 /> Remove
          </Button>
        ) : (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> Set up
          </Button>
        )
      }
    >
      {mfa.totp && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">On</Badge>
          Added {formatDateTime(mfa.totp.created_at)}, {used(mfa.totp.last_used_at)}
        </p>
      )}
      {adding && (
        <SetUpAppDialog
          onClose={(codes) => {
            setAdding(false);
            onCodes(codes);
          }}
        />
      )}
      <PasswordDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Remove the authenticator app?"
        description={
          isLast(mfa) ? offWarning : "Its codes stop working. Your security keys still do."
        }
        confirm="Remove"
        destructive
        mutation={remove}
        onConfirm={(password) => remove.mutateAsync(password)}
        done={() => toast.success("Authenticator app removed")}
      />
    </SecurityCard>
  );
}
