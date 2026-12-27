import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { enterRealm } from "@/features/realms";
import type { Realm } from "@/features/realms/types";
import { publicApi, send } from "@/lib/api";
import { noteMaintenance } from "@/lib/maintenance";
import type { KeyOptions } from "@/lib/webauthn";
import { useAuth } from "@/stores/auth";
import { useRealm } from "@/stores/realm";

/** Someone with two-factor sign-in owes a second step before they get tokens. */
export type SecondStep = {
  mfaToken: string;
  /** What they've set up: "totp" (an authenticator app), "webauthn" (keys), "recovery_codes". */
  methods: string[];
};

/**
 * `altcha` is the solved captcha payload (altcha.tsx). Resolves to null once signed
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

type Invitation = {
  realm_name: string;
  email: string;
  invited_by: string | null;
};

/** Who's inviting and to what, from an invitation link's token. */
export const useInvitation = (invite: string | undefined) =>
  useQuery({
    queryKey: ["invitation", invite],
    queryFn: () => publicApi<Invitation>(`/api/auth/invitations/${invite}/`),
    enabled: !!invite,
    retry: false,
  });

/** Joins with the account signed in, or turns the invitation down. */
export const useAnswerInvitation = (invite: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (choice: "accept" | "reject") =>
      send<Realm | null>("POST", `/api/realms/invitations/${invite}/${choice}/`),
    onSuccess: (realm) => {
      if (realm) {
        toast.success(`You joined ${realm.name}`);
        enterRealm(realm.id);
      } else {
        toast.success("Invitation declined");
      }
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
};

/** Makes an account from an invitation, and signs it in. */
export const useRegister = () =>
  useMutation({
    mutationFn: (body: { invite: string; username: string; password: string; altcha: string }) =>
      publicApi<{ access: string }>("/api/auth/register/", body),
    onSuccess: ({ access }) => {
      useAuth.getState().setAccess(access);
      // The new account is focused on the invitation's realm; let /me say which it is.
      useRealm.getState().setRealmId(null);
    },
  });
