export type RealmRole = "admin" | "member";

export type Realm = {
  id: number;
  name: string;
  role: RealmRole;
  member_count: number;
  created_at: string;
};

export type RealmMember = {
  id: number;
  username: string;
  email: string;
  role: RealmRole;
  joined_at: string;
};

export type RealmInvitation = {
  id: number;
  email: string;
  role: RealmRole;
  status: "pending" | "accepted" | "rejected";
  invited_by: string | null;
  created_at: string;
  /** The link that answers it, while it's open. */
  link: string | null;
  /** Only on the response to sending one. */
  email_sent?: boolean;
};

export type RealmRef = { id: number; name: string; role: RealmRole };

export type Me = {
  id: number;
  username: string;
  email: string;
  /** The realm this tab's requests work in; null when the user has none (or lost access). */
  realm: RealmRef | null;
  realms: RealmRef[];
  /** The release running, and the commit its image was built from (null when run locally). */
  app: { version: string; commit: string | null };
};

export const ROLES: Record<RealmRole, string> = { admin: "Admin", member: "Member" };
