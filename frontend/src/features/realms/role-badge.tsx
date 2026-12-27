import { Badge } from "@/components/ui/badge";

import { type RealmRole, ROLES } from "./types";

export function RoleBadge({ role }: { role: RealmRole }) {
  return <Badge variant={role === "admin" ? "secondary" : "outline"}>{ROLES[role]}</Badge>;
}
