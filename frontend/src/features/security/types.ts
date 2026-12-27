type Factor = { id: number; created_at: string; last_used_at: string | null };

export type SecurityKey = Factor & { name: string };

export type MfaOverview = {
  /** Signing in asks for a second factor: an app or at least one key. */
  enabled: boolean;
  totp: Factor | null;
  keys: SecurityKey[];
  recovery_codes: { left: number; total: number } | null;
};

/** Recovery codes come back only from the change that made them: show them then, once. */
export type Codes = { recovery_codes: string[] | null };
