import { create } from "zustand";

import { noteMaintenance } from "@/lib/maintenance";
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
  // Over refresh's per-IP limit: the cookie may still be good, so this isn't a sign-out.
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
