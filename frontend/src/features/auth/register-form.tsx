import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { TextField } from "@/components/form";
import { Button } from "@/components/ui/button";

import { Altcha, type AltchaHandle } from "./altcha";
import { useRegister } from "./api";

export function RegisterForm({ invite }: { invite: string }) {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const mismatch = repeat !== "" && repeat !== password;
  const [captcha, setCaptcha] = useState<string | null>(null);
  const captchaBox = useRef<AltchaHandle>(null);
  const register = useRegister();
  const submit = (altcha: string) =>
    register.mutate(
      { invite, username: username.trim(), password, altcha },
      {
        onSuccess: () => void navigate({ to: "/" }),
        // Each captcha works once: solve a new one for the next attempt.
        onError: () => captchaBox.current?.renew(),
      },
    );

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!mismatch && captcha) submit(captcha);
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
        autoComplete="new-password"
        value={password}
        required
        onChange={setPassword}
      />
      <TextField
        id="repeat"
        label="Repeat password"
        type="password"
        autoComplete="new-password"
        value={repeat}
        aria-invalid={mismatch}
        required
        onChange={setRepeat}
      />
      {mismatch && <p className="text-sm text-destructive">The passwords don't match.</p>}
      <Altcha ref={captchaBox} onChange={setCaptcha} />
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
