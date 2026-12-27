import { LogOut, Pencil, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";

import { Page, RecordState } from "@/components/page";
import { Button } from "@/components/ui/button";

import { useRealmDetail } from "./api";
import { DeleteRealmDialog } from "./delete-realm-dialog";
import { Invitations } from "./invitations";
import { InviteDialog } from "./invite-dialog";
import { LeaveRealmDialog } from "./leave-realm-dialog";
import { Members } from "./members";
import { RealmSection } from "./realm-section";
import { RenameRealmDialog } from "./rename-realm-dialog";

type Open = "invite" | "rename" | "leave" | "delete";

export function RealmPage({ id }: { id: string }) {
  const { data: realm, ...query } = useRealmDetail(id);
  const [dialog, setDialog] = useState<Open | null>(null);
  if (!realm) return <RecordState query={query} missing="Realm not found" />;

  const isAdmin = realm.role === "admin";
  const close = () => setDialog(null);
  return (
    <Page
      description={`${realm.name} · you're ${isAdmin ? "an admin" : "a member"}.`}
      actions={
        isAdmin && (
          <>
            <Button variant="outline" onClick={() => setDialog("rename")}>
              <Pencil /> Rename
            </Button>
            <Button onClick={() => setDialog("invite")}>
              <UserPlus /> Invite
            </Button>
          </>
        )
      }
    >
      <Members realm={realm} />
      {isAdmin && <Invitations realm={realm} />}
      <RealmSection title="Leave or delete">
        <div className="flex flex-wrap gap-2 rounded-xl border p-4">
          <p className="w-full text-sm text-muted-foreground">
            Leaving keeps the realm and its data for everyone else. Deleting removes the realm and
            all of its units, transactions, bills and summaries for every member.
          </p>
          <Button variant="outline" onClick={() => setDialog("leave")}>
            <LogOut /> Leave realm
          </Button>
          {isAdmin && (
            <Button variant="destructive" onClick={() => setDialog("delete")}>
              <Trash2 /> Delete realm
            </Button>
          )}
        </div>
      </RealmSection>

      {dialog === "invite" && <InviteDialog realm={realm} onClose={close} />}
      {dialog === "rename" && <RenameRealmDialog realm={realm} onClose={close} />}
      {dialog === "leave" && <LeaveRealmDialog realm={realm} onClose={close} />}
      {dialog === "delete" && <DeleteRealmDialog realm={realm} onClose={close} />}
    </Page>
  );
}
