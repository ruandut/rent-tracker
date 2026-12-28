import { Copy } from "lucide-react";
import { useState } from "react";

import { SelectField, TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copyText } from "@/lib/clipboard";

import { useInvite } from "./api";
import type { Realm, RealmInvitation, RealmRole } from "./types";

/** Invites someone by email, then shows the link they join with. */
export function InviteDialog({ realm, onClose }: { realm: Realm; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RealmRole>("member");
  const invite = useInvite(realm.id);
  if (invite.data) return <InviteSentDialog invitation={invite.data} onClose={onClose} />;

  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title="Invite someone"
      description="They get a link to join with, using their account or a new one. It works once, for 7 days."
      submit={invite.isPending ? "Inviting…" : "Invite"}
      pending={invite.isPending}
      error={invite.error?.message}
      onSubmit={() => invite.mutate({ email, role })}
    >
      <TextField
        id="invite-email"
        label="Email"
        type="email"
        required
        value={email}
        onChange={setEmail}
      />
      <SelectField
        id="invite-role"
        label="Role"
        hint="Admins can invite people, change roles, delivery settings and delete the realm."
        value={role}
        onChange={(value) => setRole(value as RealmRole)}
      >
        <option value="member">Member</option>
        <option value="admin">Admin</option>
      </SelectField>
    </FormDialog>
  );
}

function InviteSentDialog({
  invitation,
  onClose,
}: {
  invitation: RealmInvitation;
  onClose: () => void;
}) {
  const { link } = invitation;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invitation for {invitation.email}</DialogTitle>
          <DialogDescription>
            {invitation.email_sent
              ? "We emailed them. You can also send them this link yourself."
              : "Email isn't set up on this server, so send them this link yourself."}
          </DialogDescription>
        </DialogHeader>
        {link && (
          <div className="flex min-w-0 gap-2">
            <Input
              readOnly
              aria-label="Invite link"
              value={link}
              onFocus={(e) => e.target.select()}
            />
            <Button variant="outline" onClick={() => void copyText(link, "Invite link copied")}>
              <Copy /> Copy
            </Button>
          </div>
        )}
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
