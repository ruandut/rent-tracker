import { useNavigate } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import { useState } from "react";

import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { useMe, useRealms, useSwitchRealm } from "./api";
import { CreateRealmDialog } from "./create-realm-dialog";
import { RoleBadge } from "./role-badge";

/** `create` opens the New realm dialog straight away, for the realm menu's link. */
export function RealmsPage({ create }: { create: boolean }) {
  const navigate = useNavigate();
  const me = useMe();
  const realms = useRealms();
  const switchRealm = useSwitchRealm();
  const [creating, setCreating] = useState(false);
  const close = () => {
    setCreating(false);
    if (create) void navigate({ to: "/realms", search: {}, replace: true });
  };
  const currentId = me.data?.realm?.id;

  return (
    <Page
      description="Each realm is a separate set of books, shared with the people you invite."
      actions={
        <Button onClick={() => setCreating(true)}>
          <Plus /> New realm
        </Button>
      }
    >
      <ListState
        query={realms}
        rows={realms.data}
        skeletonRows={2}
        empty={
          <EmptyState title="You're not in any realm">
            Create one for your own books, or open the invitation link someone sent you.
          </EmptyState>
        }
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Members</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Switch</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((realm) => (
                <TableRow
                  key={realm.id}
                  className="cursor-pointer"
                  onClick={() =>
                    void navigate({
                      to: "/realms/$realmId",
                      params: { realmId: String(realm.id) },
                    })
                  }
                >
                  <TableCell className={`${flexCell} font-medium`}>{realm.name}</TableCell>
                  <TableCell>
                    <RoleBadge role={realm.role} />
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {realm.member_count}
                  </TableCell>
                  <TableCell className="text-right">
                    {realm.id === currentId ? (
                      <span className="inline-flex h-7 items-center gap-1 text-sm text-muted-foreground">
                        <Check className="size-4" /> Current
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        disabled={switchRealm.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          switchRealm.mutate(realm);
                        }}
                      >
                        Switch
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>
      {(creating || create) && <CreateRealmDialog onClose={close} />}
    </Page>
  );
}
