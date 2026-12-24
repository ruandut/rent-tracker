import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CrudDialog } from "@/components/crud-dialog";
import { Field } from "@/components/form";
import { EmptyState, flexCell, Page, TableSkeleton } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { enterRealm, useSwitchRealm } from "@/features/realms/use-realms";
import { api, useMe } from "@/lib/api";
import type { Realm } from "@/lib/types";

export const Route = createFileRoute("/_app/realms/")({
  staticData: { title: "Realms" },
  validateSearch: (search: Record<string, unknown>): { create?: boolean } =>
    search.create ? { create: true } : {},
  component: RealmsPage,
});

function RealmsPage() {
  const { create } = Route.useSearch();
  const navigate = useNavigate();
  const me = useMe();
  const realms = useQuery({ queryKey: ["realms"], queryFn: () => api<Realm[]>("/api/realms/") });
  const switchRealm = useSwitchRealm();
  const [creating, setCreating] = useState(false);
  const open = creating || !!create;
  const setOpen = (value: boolean) => {
    setCreating(value);
    if (!value && create) void navigate({ to: "/realms", search: {}, replace: true });
  };
  const currentId = me.data?.realm?.id;

  return (
    <Page
      description="Each realm is a separate set of books, shared with the people you invite."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus /> New realm
        </Button>
      }
    >
      {realms.isPending && !realms.data ? (
        <TableSkeleton rows={2} />
      ) : realms.data?.length ? (
        <div className="rounded-xl border">
          <Table>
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
              {realms.data.map((realm) => (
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
                    <Badge variant={realm.role === "admin" ? "secondary" : "outline"}>
                      {realm.role === "admin" ? "Admin" : "Member"}
                    </Badge>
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
          </Table>
        </div>
      ) : (
        <EmptyState title="You're not in any realm">
          Create one for your own books, or open the invitation link someone sent you.
        </EmptyState>
      )}
      <CreateRealmDialog open={open} onOpenChange={setOpen} />
    </Page>
  );
}

function CreateRealmDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: () =>
      api<Realm>("/api/realms/", { method: "POST", body: JSON.stringify({ name }) }),
    onSuccess: (realm) => {
      onOpenChange(false);
      setName("");
      toast.success(`${realm.name} created`);
      // The server focused the new realm; follow it in this tab.
      enterRealm(realm.id);
      void navigate({ to: "/" });
    },
  });
  return (
    <CrudDialog
      open={open}
      onOpenChange={(value) => {
        onOpenChange(value);
        if (!value) create.reset();
      }}
      title="New realm"
      description="It starts empty, with the George municipal template and a maintenance tag. You'll be its admin."
      onSubmit={() => create.mutate()}
      saving={create.isPending}
      error={create.error?.message}
    >
      <Field label="Name" htmlFor="realm-name">
        <Input
          id="realm-name"
          required
          placeholder="Beach house, Mom's flats…"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
    </CrudDialog>
  );
}
