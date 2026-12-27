import { LogOut } from "lucide-react";
import { useState } from "react";

import { ChooseOption, idOrNull, SelectField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";

import { useLeaveRealm, useMe, useMembers } from "./api";
import type { Realm } from "./types";
import { useGone } from "./use-gone";

export function LeaveRealmDialog({ realm, onClose }: { realm: Realm; onClose: () => void }) {
  const [newAdmin, setNewAdmin] = useState("");
  const me = useMe();
  const members = useMembers(realm.id);
  const leave = useLeaveRealm(realm);
  const gone = useGone(realm);
  const others = members.data?.filter((member) => member.id !== me.data?.id) ?? [];
  const alone = members.isSuccess && others.length === 0;
  const mustHandOver =
    others.length > 0 &&
    realm.role === "admin" &&
    !others.some((member) => member.role === "admin");

  return (
    <FormDialog
      destructive
      onOpenChange={(open) => !open && onClose()}
      title={`Leave ${realm.name}?`}
      description={
        alone
          ? "You're its only member, so there's nobody to leave it to. Delete it instead if you're done with it."
          : "You'll lose access to its books until someone invites you again."
      }
      submit={
        <>
          <LogOut /> Leave
        </>
      }
      pending={leave.isPending}
      disabled={!members.data || alone || (mustHandOver && !newAdmin)}
      error={leave.error?.message}
      onSubmit={() => leave.mutate(idOrNull(newAdmin), { onSuccess: gone })}
    >
      {mustHandOver && (
        <SelectField
          id="new-admin"
          label="Who takes over as admin?"
          required
          value={newAdmin}
          onChange={setNewAdmin}
        >
          <ChooseOption>Choose someone…</ChooseOption>
          {others.map((member) => (
            <option key={member.id} value={member.id}>
              {member.username}
            </option>
          ))}
        </SelectField>
      )}
    </FormDialog>
  );
}
