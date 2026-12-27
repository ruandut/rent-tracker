import { Copy, X } from "lucide-react";

import { flexCell, ListTable } from "@/components/page";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import { copyText } from "@/lib/clipboard";

import { useCancelInvitation, useInvitations } from "./api";
import { RealmSection } from "./realm-section";
import { RoleBadge } from "./role-badge";
import type { Realm, RealmInvitation } from "./types";

/** Invitations waiting for an answer, for the realm's admins. Nothing shows without any. */
export function Invitations({ realm }: { realm: Realm }) {
  const invitations = useInvitations(realm.id);
  if (!invitations.data?.length) return null;
  return (
    <RealmSection title="Pending invitations">
      <ListTable>
        <TableBody>
          {invitations.data.map((invitation) => (
            <InvitationRow key={invitation.id} realmId={realm.id} invitation={invitation} />
          ))}
        </TableBody>
      </ListTable>
    </RealmSection>
  );
}

function InvitationRow({ realmId, invitation }: { realmId: number; invitation: RealmInvitation }) {
  const cancel = useCancelInvitation(realmId, invitation.id);
  return (
    <TableRow>
      <TableCell className={`${flexCell} font-medium`}>{invitation.email}</TableCell>
      <TableCell className="hidden sm:table-cell">
        <RoleBadge role={invitation.role} />
      </TableCell>
      <TableCell className="py-1 text-right whitespace-nowrap">
        {invitation.link && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7"
            onClick={() => void copyText(invitation.link ?? "", "Invite link copied")}
          >
            <Copy /> <span className="hidden sm:inline">Copy link</span>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label="Cancel invitation"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate()}
        >
          <X />
        </Button>
      </TableCell>
    </TableRow>
  );
}
