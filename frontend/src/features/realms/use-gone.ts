import { useNavigate } from "@tanstack/react-router";

import { useMe } from "./api";
import { enterRealm } from "./enter-realm";
import type { Realm } from "./types";

/** After leaving or deleting: back to the realm list, and off this realm if the tab was on it. */
export function useGone(realm: Realm) {
  const navigate = useNavigate();
  const me = useMe();
  return () => {
    if (me.data?.realm?.id === realm.id) enterRealm(null);
    void navigate({ to: "/realms" });
  };
}
