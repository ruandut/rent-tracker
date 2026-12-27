import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, send } from "@/lib/api";
import { createCredential, keyError, type KeyOptions } from "@/lib/webauthn";

import type { Codes, MfaOverview, SecurityKey } from "./types";

/**
 * Two-factor sign-in for the signed-in person, from django-foundation's foundation.mfa under
 * /api/auth/mfa/. It belongs to the account, not a realm, so nothing here is realm-scoped.
 */
const MFA = "/api/auth/mfa/";

export function useMfa() {
  return useQuery({ queryKey: ["mfa"], queryFn: () => api<MfaOverview>(MFA) });
}

const mfa = <T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: object) =>
  send<T>(method, MFA + path, body);

function useMfaMutation<V, T>(fn: (vars: V) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mfa"] }),
  });
}

/**
 * A new secret for an authenticator app, as a QR code (`svg`) and as text to type in. A query,
 * not a mutation, so React's double mount in development asks once; dropped as soon as the
 * dialog closes, so opening it again makes a fresh one. The server waits 10 minutes for it.
 */
export const useStartApp = () =>
  useQuery({
    queryKey: ["mfa-app-setup"],
    queryFn: () => mfa<{ secret: string; url: string; svg: string }>("POST", "totp/setup/"),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

export const useActivateApp = () =>
  useMfaMutation((vars: { code: string; password: string }) => mfa<Codes>("POST", "totp/", vars));

export const useRemoveApp = () =>
  useMfaMutation((password: string) => mfa<null>("DELETE", "totp/", { password }));

/** Asks the browser for a new key or passkey, then saves it under `name`. */
export const useAddKey = () =>
  useMfaMutation(async (vars: { name: string; password: string }) => {
    const options = await mfa<KeyOptions>("POST", "keys/options/");
    let credential: object;
    try {
      credential = await createCredential(options);
    } catch (error) {
      throw new Error(keyError(error));
    }
    return mfa<Codes & { id: number }>("POST", "keys/", { ...vars, credential });
  });

export const useRenameKey = () =>
  useMfaMutation((vars: { id: number; name: string }) =>
    mfa<SecurityKey>("PATCH", `keys/${vars.id}/`, { name: vars.name }),
  );

export const useRemoveKey = () =>
  useMfaMutation((vars: { id: number; password: string }) =>
    mfa<null>("DELETE", `keys/${vars.id}/`, { password: vars.password }),
  );

export const useNewRecoveryCodes = () =>
  useMfaMutation((password: string) => mfa<Codes>("POST", "recovery-codes/", { password }));
