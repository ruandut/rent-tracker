import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { useRealm } from "@/stores/realm";

import type { Me } from "./types";

/** Keyed by the tab's realm, as the answer depends on the X-Realm header sent with it. */
export function useMe() {
  const realmId = useRealm((s) => s.realmId);
  return useQuery({ queryKey: ["me", realmId], queryFn: () => api<Me>("/api/auth/me/") });
}
