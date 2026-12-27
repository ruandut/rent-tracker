import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, send } from "@/lib/api";
import { useAction } from "@/lib/queries";
import { useRealm } from "@/stores/realm";

import { enterRealm } from "./enter-realm";
import type { Me, Realm, RealmInvitation, RealmMember, RealmRef, RealmRole } from "./types";

const REALMS = "realms";
const url = (realm: number | string, rest = "") => `/api/realms/${realm}/${rest}`;

/** Keyed by the tab's realm, as the answer depends on the X-Realm header sent with it. */
export function useMe() {
  const realmId = useRealm((s) => s.realmId);
  return useQuery({ queryKey: ["me", realmId], queryFn: () => api<Me>("/api/auth/me/") });
}

/** The realms you're in. */
export const useRealms = () =>
  useQuery({ queryKey: [REALMS], queryFn: () => api<Realm[]>("/api/realms/") });

export const useRealmDetail = (id: string) =>
  useQuery({ queryKey: [REALMS, id], queryFn: () => api<Realm>(url(id)) });

export const useMembers = (realm: number) =>
  useQuery({
    queryKey: [REALMS, realm, "members"],
    queryFn: () => api<RealmMember[]>(url(realm, "members/")),
  });

/** Invitations nobody has answered yet. Only admins can see them. */
export const useInvitations = (realm: number) =>
  useQuery({
    queryKey: [REALMS, realm, "invitations"],
    queryFn: () => api<RealmInvitation[]>(url(realm, "invitations/")),
  });

/** Switch realms, and make it the one new sessions open in. */
export function useSwitchRealm() {
  return useMutation({
    mutationFn: (realm: Pick<RealmRef, "id" | "name">) => send("POST", url(realm.id, "switch/")),
    onSuccess: (_data, realm) => {
      enterRealm(realm.id);
      toast.success(`Switched to ${realm.name}`);
    },
    onError: (error) => toast.error(error.message),
  });
}

/** Starts a realm, which the server then opens for you: follow it in this tab. */
export const useCreateRealm = () =>
  useMutation({
    mutationFn: (name: string) => send<Realm>("POST", "/api/realms/", { name }),
    onSuccess: (realm) => {
      toast.success(`${realm.name} created`);
      enterRealm(realm.id);
    },
  });

export const useRenameRealm = (realm: number) =>
  useAction({
    run: (name: string) => send<Realm>("PATCH", url(realm), { name }),
    done: "Realm renamed",
  });

/** The last admin says who takes over. */
export const useLeaveRealm = (realm: Realm) =>
  useAction({
    run: (new_admin: number | null) => send("POST", url(realm.id, "leave/"), { new_admin }),
    done: `You left ${realm.name}`,
  });

/** Its name is typed out to confirm. */
export const useDeleteRealm = (realm: Realm) =>
  useAction({
    run: (confirm: string) => send("DELETE", url(realm.id), { confirm }),
    done: `${realm.name} deleted`,
  });

export const useSetRole = (realm: number, member: RealmMember) =>
  useAction({
    run: (role: RealmRole) => send("PATCH", url(realm, `members/${member.id}/`), { role }),
    done: "Role updated",
    toastError: true,
  });

export const useRemoveMember = (realm: number, member: RealmMember) =>
  useAction({
    run: () => send("DELETE", url(realm, `members/${member.id}/`)),
    done: `${member.username} removed`,
    toastError: true,
  });

export const useInvite = (realm: number) =>
  useAction({
    run: (body: { email: string; role: RealmRole }) =>
      send<RealmInvitation>("POST", url(realm, "invitations/"), body),
  });

export const useCancelInvitation = (realm: number, invitation: number) =>
  useAction({
    run: () => send("DELETE", url(realm, `invitations/${invitation}/`)),
    done: "Invitation cancelled",
    toastError: true,
  });
