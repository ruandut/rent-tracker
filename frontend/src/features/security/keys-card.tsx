import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { webauthnAvailable } from "@/lib/webauthn";

import { AddKeyDialog } from "./add-key-dialog";
import { useRemoveKey } from "./api";
import { isLast, offWarning, used } from "./last-factor";
import { PasswordDialog } from "./password-dialog";
import { RenameKeyDialog } from "./rename-key-dialog";
import { SecurityCard } from "./security-card";
import type { MfaOverview, SecurityKey } from "./types";

export function KeysCard({
  mfa,
  onCodes,
}: {
  mfa: MfaOverview;
  onCodes: (codes: string[] | null) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<SecurityKey | null>(null);
  const [removing, setRemoving] = useState<SecurityKey | null>(null);
  const available = webauthnAvailable();
  const remove = useRemoveKey();

  return (
    <SecurityCard
      icon={<KeyRound className="size-4" />}
      title="Security keys and passkeys"
      description="A USB or NFC key, or a passkey kept by your phone, laptop or password manager."
      action={
        <Button
          size="sm"
          variant={mfa.totp ? "outline" : "default"}
          disabled={!available}
          onClick={() => setAdding(true)}
        >
          <Plus /> Add a key
        </Button>
      }
    >
      {!available && (
        <p className="mb-3 text-sm text-muted-foreground">
          Keys only work when Rent Tracker is opened on its https address, not over http on the
          local network. Open it there to add or use one.
        </p>
      )}
      {mfa.keys.length ? (
        <ul className="divide-y rounded-lg border">
          {mfa.keys.map((key) => (
            <li key={key.id} className="flex items-center gap-2 px-3 py-2">
              <div className="grid min-w-0 flex-1">
                <span className="truncate text-sm font-medium">{key.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  Added {formatDateTime(key.created_at)}, {used(key.last_used_at)}
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Rename ${key.name}`}
                onClick={() => setRenaming(key)}
              >
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${key.name}`}
                onClick={() => setRemoving(key)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No keys yet.</p>
      )}
      {adding && (
        <AddKeyDialog
          onClose={(codes) => {
            setAdding(false);
            onCodes(codes);
          }}
        />
      )}
      {renaming && <RenameKeyDialog securityKey={renaming} onClose={() => setRenaming(null)} />}
      <PasswordDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? "this key"}?`}
        description={
          isLast(mfa)
            ? offWarning
            : "It can't be used to sign in any more. Remove it from the device too if you like."
        }
        confirm="Remove"
        destructive
        mutation={remove}
        onConfirm={(password) => remove.mutateAsync({ id: removing!.id, password })}
        done={() => toast.success("Key removed")}
      />
    </SecurityCard>
  );
}
