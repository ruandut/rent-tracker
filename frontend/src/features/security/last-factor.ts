import { formatDateTime } from "@/lib/format";

import type { MfaOverview } from "./types";

export const used = (at: string | null) => (at ? `last used ${formatDateTime(at)}` : "never used");

/** "Turns 2FA off" only when this is the last app or key. */
export const isLast = (mfa: MfaOverview) => (mfa.totp ? 1 : 0) + mfa.keys.length === 1;

export const offWarning =
  "This is your last app or key: two-factor sign-in turns off with it, and your recovery codes are deleted.";
