import { flexCell, ListState, ListTable } from "@/components/page";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { useMe, useMembers } from "./api";
import { MemberMenu } from "./member-menu";
import { RealmSection } from "./realm-section";
import { RoleBadge } from "./role-badge";
import type { Realm } from "./types";

export function Members({ realm }: { realm: Realm }) {
  const me = useMe();
  const members = useMembers(realm.id);
  const myId = me.data?.id;
  const isAdmin = realm.role === "admin";
  return (
    <RealmSection title="Members">
      <ListState query={members} rows={members.data} skeletonRows={2} empty={null}>
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden sm:table-cell">Email</TableHead>
                <TableHead>Role</TableHead>
                {isAdmin && (
                  <TableHead className="w-10">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((member) => (
                <TableRow key={member.id}>
                  <TableCell className={`${flexCell} font-medium`}>
                    {member.username}
                    {member.id === myId && (
                      <span className="font-normal text-muted-foreground"> (you)</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground sm:table-cell">
                    {member.email || "—"}
                  </TableCell>
                  <TableCell>
                    <RoleBadge role={member.role} />
                  </TableCell>
                  {isAdmin && (
                    <TableCell className="py-1">
                      {member.id !== myId && <MemberMenu realmId={realm.id} member={member} />}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>
    </RealmSection>
  );
}
