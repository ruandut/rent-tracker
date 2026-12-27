import { MoreHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useRemoveMember, useSetRole } from "./api";
import type { RealmMember } from "./types";

/** What an admin can do about another member. */
export function MemberMenu({ realmId, member }: { realmId: number; member: RealmMember }) {
  const setRole = useSetRole(realmId, member);
  const remove = useRemoveMember(realmId, member);
  const next = member.role === "admin" ? "member" : "admin";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Member actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setRole.mutate(next)}>
          Make {next === "admin" ? "an admin" : "a member"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => remove.mutate()}>
          Remove from realm
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
