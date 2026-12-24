import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Home } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Altcha, type AltchaHandle } from "@/components/altcha";
import { Field } from "@/components/form";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { enterRealm } from "@/features/realms/use-realms";
import { api, ApiError, useMe } from "@/lib/api";
import { noteMaintenance } from "@/lib/maintenance";
import type { Realm } from "@/lib/types";
import { isLoggedIn, logout, useAuth } from "@/stores/auth";
import { useRealm } from "@/stores/realm";

type Invitation = {
  realm_name: string;
  email: string;
  invited_by: string | null;
};

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): { invite?: string } =>
    typeof search.invite === "string" ? { invite: search.invite } : {},
  component: RegisterPage,
});

/** Public, unauthenticated JSON: these calls must not carry an old session's token. */
async function publicApi<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await noteMaintenance(res);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/**
 * Joining by invitation link, with the account that's signed in or a new one. There is no open
 * sign-up: without an invite, this says so. The link is the only way to answer an invitation.
 */
function RegisterPage() {
  const { invite } = Route.useSearch();
  const invitation = useQuery({
    queryKey: ["invitation", invite],
    queryFn: () => publicApi<Invitation>(`/api/auth/invitations/${invite}/`),
    enabled: !!invite,
    retry: false,
  });
  // Asks the server once whether this browser is signed in; the access token isn't kept on reload.
  const session = useQuery({
    queryKey: ["invitation", "signed-in"],
    queryFn: isLoggedIn,
    enabled: !!invite,
    retry: false,
    // Asked afresh each time: signing in and coming back here changes the answer.
    gcTime: 0,
  });

  return (
    <div className="relative flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="mb-2 flex size-9 items-center justify-center rounded-md bg-emerald-600 text-white">
            <Home className="size-5" />
          </div>
          {invitation.data ? (
            <>
              <CardTitle className="text-xl">Join {invitation.data.realm_name}</CardTitle>
              <CardDescription>
                {invitation.data.invited_by ?? "Someone"} invited {invitation.data.email} to share
                these books on Rent Tracker.
              </CardDescription>
            </>
          ) : (
            <CardTitle className="text-xl">Rent Tracker</CardTitle>
          )}
        </CardHeader>
        <CardContent>
          {!invite || invitation.isError ? (
            <p className="text-sm text-muted-foreground">
              This invitation link isn't valid. It may have expired, or been used or cancelled. Ask
              whoever invited you for a new one, or{" "}
              <Link to="/login" className="underline underline-offset-4">
                sign in
              </Link>
              .
            </p>
          ) : !invitation.data || session.isPending ? (
            <div className="grid gap-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : session.data ? (
            <AnswerInvitation
              invite={invite}
              realmName={invitation.data.realm_name}
              onSignedOut={() => void session.refetch()}
            />
          ) : (
            <div className="grid gap-4">
              <RegisterForm invite={invite} />
              <p className="text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link to="/login" search={{ invite }} className="underline underline-offset-4">
                  Sign in to join
                </Link>
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Someone signed in joins with that account, whatever address the invitation was sent to. */
function AnswerInvitation({
  invite,
  realmName,
  onSignedOut,
}: {
  invite: string;
  realmName: string;
  onSignedOut: () => void;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const answer = useMutation({
    mutationFn: (choice: "accept" | "reject") =>
      api<Realm | null>(`/api/realms/invitations/${invite}/${choice}/`, { method: "POST" }),
    onSuccess: (realm) => {
      if (realm) {
        toast.success(`You joined ${realm.name}`);
        enterRealm(realm.id);
      } else {
        toast.success("Invitation declined");
      }
      void queryClient.invalidateQueries({ queryKey: ["me"] });
      void navigate({ to: "/" });
    },
  });
  const switchAccount = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["me"] });
      onSignedOut();
    },
  });
  const busy = answer.isPending || switchAccount.isPending;

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        You're signed in as{" "}
        <span className="font-medium text-foreground">{me.data?.username ?? "…"}</span>. Accepting
        adds {realmName} to this account.
      </p>
      {answer.error && <p className="text-sm text-destructive">{answer.error.message}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={busy} onClick={() => answer.mutate("reject")}>
          Decline
        </Button>
        <Button disabled={busy} onClick={() => answer.mutate("accept")}>
          Accept
        </Button>
      </div>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => switchAccount.mutate()}>
        Use another account
      </Button>
    </div>
  );
}

function RegisterForm({ invite }: { invite: string }) {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const mismatch = repeat !== "" && repeat !== password;
  const [captcha, setCaptcha] = useState<string | null>(null);
  const altcha = useRef<AltchaHandle>(null);
  const register = useMutation({
    mutationFn: (payload: string) =>
      publicApi<{ access: string }>("/api/auth/register/", {
        invite,
        username: username.trim(),
        password,
        altcha: payload,
      }),
    // Each captcha works once: solve a new one for the next attempt.
    onError: () => altcha.current?.renew(),
    onSuccess: ({ access }) => {
      useAuth.getState().setAccess(access);
      // The new account is focused on the invitation's realm; let /me say which it is.
      useRealm.getState().setRealmId(null);
      void navigate({ to: "/" });
    },
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!mismatch && captcha) register.mutate(captcha);
      }}
    >
      <Field label="Username" htmlFor="username">
        <Input
          id="username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </Field>
      <Field label="Repeat password" htmlFor="repeat">
        <Input
          id="repeat"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          aria-invalid={mismatch}
          required
        />
      </Field>
      {mismatch && <p className="text-sm text-destructive">The passwords don't match.</p>}
      <Altcha ref={altcha} onChange={setCaptcha} />
      {register.error && <p className="text-sm text-destructive">{register.error.message}</p>}
      <Button type="submit" disabled={register.isPending || mismatch || !captcha}>
        {register.isPending
          ? "Creating your account…"
          : captcha
            ? "Create account and join"
            : "Checking you're human…"}
      </Button>
    </form>
  );
}
