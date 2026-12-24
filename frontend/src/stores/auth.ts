import { create } from "zustand";

import { noteMaintenance } from "@/lib/maintenance";
import type { KeyOptions } from "@/lib/webauthn";
import { useMaintenance } from "@/stores/maintenance";

type AuthState = {
  /** The access token (15 minutes), in this tab's memory only: never persisted. */
  access: string | null;
  setAccess: (access: string) => void;
  clear: () => void;
};

/**
 * The refresh token is an HttpOnly cookie that only /api/auth/token/refresh/ and logout/ see
 * (django-foundation, spec 0018), so no script on the page can read it. The access token lives
 * here, gone on reload: the first page asks refresh/ for a new one.
 */
export const useAuth = create<AuthState>()((set) => ({
  access: null,
  setAccess: (access) => {
    signedOut = false;
    set({ access });
  },
  clear: () => {
    signedOut = true;
    set({ access: null });
  },
}));

// The server just said this tab has no session: the login page's guard needn't ask again.
let signedOut = false;

// Before 0018 both tokens were persisted here. They no longer work: drop them.
localStorage.removeItem("rent-tracker.auth");

/**
 * Whether this tab is signed in, refreshing once if it has no access token yet (on load). Down
 * for maintenance counts as signed in: the maintenance page shows, and the cookie is kept.
 */
export async function isLoggedIn(): Promise<boolean> {
  if (useAuth.getState().access) return true;
  if (signedOut) return false;
  if (await refreshAccessToken()) return true;
  return useMaintenance.getState().active;
}

/** Someone with two-factor sign-in owes a second step before they get tokens. */
export type SecondStep = {
  mfaToken: string;
  /** What they've set up: "totp" (an authenticator app), "webauthn" (keys), "recovery_codes". */
  methods: string[];
};

/**
 * `altcha` is the solved captcha payload (components/altcha.tsx). Resolves to null once signed
 * in, or to the second step for someone with 2FA (finish it with `finishLogin`).
 */
export async function login(
  username: string,
  password: string,
  altcha: string,
): Promise<SecondStep | null> {
  const res = await fetch("/api/auth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, altcha }),
  });
  await noteMaintenance(res);
  if (!res.ok) throw new Error(await loginError(res));
  const body = (await res.json()) as
    | { access: string }
    | { mfa_required: true; mfa_token: string; methods: string[] };
  if ("mfa_required" in body) return { mfaToken: body.mfa_token, methods: body.methods };
  useAuth.getState().setAccess(body.access);
  return null;
}

/** Why a second step failed. "expired": start again with the password. "locked": wait. */
export class SecondStepError extends Error {
  code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

async function secondStep<T>(path: string, body: object): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  await noteMaintenance(res);
  const data = (await res.json().catch(() => null)) as
    | (T & { detail?: string; code?: string })
    | null;
  if (!res.ok)
    throw new SecondStepError(
      data?.detail ?? (res.status === 429 ? "Too many tries. Wait a minute." : "Sign in failed"),
      data?.code ?? "invalid",
    );
  return data as T;
}

/** Options for the browser to ask one of the person's security keys to sign in. */
export const loginKeyOptions = (mfaToken: string) =>
  secondStep<KeyOptions>("/api/auth/mfa/login/key-options/", { mfa_token: mfaToken });

/** Finishes signing in with a code (from the app, or a recovery code) or a key's answer. */
export async function finishLogin(
  mfaToken: string,
  proof: { code: string } | { credential: object },
): Promise<void> {
  const { access } = await secondStep<{ access: string }>("/api/auth/mfa/login/", {
    mfa_token: mfaToken,
    ...proof,
  });
  useAuth.getState().setAccess(access);
}

async function loginError(res: Response): Promise<string> {
  if (res.status === 401) return "Wrong username or password";
  const body = (await res.json().catch(() => null)) as {
    altcha?: string[];
    detail?: string;
  } | null;
  // 400 is the captcha's verdict; 429 a rate limit, whose detail says how long to wait.
  return body?.altcha?.[0] ?? body?.detail ?? "Login failed";
}

/** Refresh and sign-out read the cookie, so they need this header: another site can't send it. */
const COOKIE_ROUTE_HEADERS = { "X-Requested-With": "rent-tracker" };

async function postRefresh(): Promise<Response> {
  return fetch("/api/auth/token/refresh/", {
    method: "POST",
    credentials: "same-origin",
    headers: COOKIE_ROUTE_HEADERS,
  });
}

async function refreshOnce(): Promise<string | null> {
  let res = await postRefresh();
  // Another tab refreshed with the same cookie a moment ago; the browser now holds its new one.
  if (res.status === 401) {
    const body = (await res
      .clone()
      .json()
      .catch(() => null)) as { code?: string } | null;
    if (body?.code === "token_rotated") res = await postRefresh();
  }
  // Down for maintenance: keep the cookie for when the app is back.
  if (await noteMaintenance(res)) return null;
  // Over the sign-in routes' per-IP limit (shared with signing in): the cookie may still be
  // good, so this isn't a sign-out.
  if (res.status === 429) return null;
  if (!res.ok) {
    useAuth.getState().clear();
    return null;
  }
  const { access } = (await res.json()) as { access: string };
  useAuth.getState().setAccess(access);
  return access;
}

// Concurrent 401s in a tab share one refresh, and tabs take turns where the browser has Web
// Locks (not over plain http): refresh tokens rotate, and a used one sent again ends the session.
let refreshing: Promise<string | null> | null = null;

export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= (
    "locks" in navigator
      ? navigator.locks.request("rent-tracker.refresh", refreshOnce)
      : refreshOnce()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Ends this session on the server (its refresh token is blacklisted) and in this tab. */
export async function logout(): Promise<void> {
  await fetch("/api/auth/token/logout/", {
    method: "POST",
    credentials: "same-origin",
    headers: COOKIE_ROUTE_HEADERS,
  }).catch(() => null);
  useAuth.getState().clear();
}
