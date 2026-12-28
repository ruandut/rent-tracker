import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowDown } from "lucide-react";
import { useRef, useState } from "react";

import { TextField } from "@/components/form";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Walkthrough } from "@/features/showcase";
import { useRealm } from "@/stores/realm";

import { Altcha, type AltchaHandle } from "./altcha";
import { login, type SecondStep } from "./api";
import { AuthCard } from "./auth-card";
import { SecondStepForm } from "./second-step-form";

/** `invite` is an invitation link's token, to go back to it once signed in. */
export function LoginPage({ invite }: { invite?: string }) {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const altcha = useRef<AltchaHandle>(null);
  const [step, setStep] = useState<SecondStep | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const signedIn = () => {
    // Start from the realm this account last used, not whatever this browser last showed.
    useRealm.getState().setRealmId(null);
    if (invite) void navigate({ to: "/register", search: { invite } });
    else void navigate({ to: "/" });
  };
  const signIn = useMutation({
    mutationFn: (payload: string) => login(username, password, payload),
    // Each captcha works once: solve a new one for the next attempt (or for starting over).
    onSettled: () => altcha.current?.renew(),
    onSuccess: (next) => {
      setNotice(null);
      if (next) setStep(next);
      else signedIn();
    },
  });

  return (
    <div className="relative grid min-h-svh bg-muted/40 lg:grid-cols-[minmax(0,1.5fr)_minmax(24rem,1fr)]">
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle />
      </div>
      {/* On a phone the sign-in comes first and the walkthrough follows below it. */}
      <div
        id="walkthrough"
        className="order-2 flex min-w-0 items-center justify-center border-t bg-[radial-gradient(ellipse_at_top_left,color-mix(in_oklab,var(--color-emerald-500)_12%,transparent),transparent_60%)] px-4 py-10 sm:px-8 lg:order-1 lg:border-t-0 lg:border-r lg:px-12 xl:px-16"
      >
        <Walkthrough className="w-full max-w-4xl" />
      </div>
      <div className="order-1 flex min-h-svh flex-col items-center justify-center gap-6 p-4 lg:order-2">
        <AuthCard
          title="Rent Tracker"
          description={
            step
              ? "Two-factor sign-in is on for this account. Confirm it's you."
              : "Sign in to see what's moving through the rental account."
          }
        >
          {step && (
            <SecondStepForm
              step={step}
              onDone={signedIn}
              onStartOver={(message) => {
                setStep(null);
                setPassword("");
                setNotice(message);
              }}
            />
          )}
          <form
            hidden={!!step}
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (captcha) signIn.mutate(captcha);
            }}
          >
            <TextField
              id="username"
              label="Username"
              autoComplete="username"
              value={username}
              required
              onChange={setUsername}
            />
            <TextField
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              required
              onChange={setPassword}
            />
            <Altcha ref={altcha} onChange={setCaptcha} />
            {notice && !signIn.error && <p className="text-sm text-destructive">{notice}</p>}
            {signIn.error && <p className="text-sm text-destructive">{signIn.error.message}</p>}
            <Button type="submit" disabled={signIn.isPending || !captcha}>
              {signIn.isPending ? "Signing in…" : captcha ? "Sign in" : "Checking you're human…"}
            </Button>
          </form>
        </AuthCard>
        <a
          href="#walkthrough"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline lg:hidden"
        >
          No account? Take a look inside <ArrowDown className="size-4" />
        </a>
      </div>
    </div>
  );
}
