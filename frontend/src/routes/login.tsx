import { createFileRoute, redirect } from "@tanstack/react-router";

import { LoginPage } from "@/features/auth/login-page";
import { isLoggedIn } from "@/stores/auth";

export const Route = createFileRoute("/login")({
  // An invitation link's token, to go back to it once signed in.
  validateSearch: (search: Record<string, unknown>): { invite?: string } =>
    typeof search.invite === "string" ? { invite: search.invite } : {},
  beforeLoad: async ({ search }) => {
    if (!(await isLoggedIn())) return;
    if (search.invite) throw redirect({ to: "/register", search: { invite: search.invite } });
    throw redirect({ to: "/" });
  },
  component: Login,
});

function Login() {
  return <LoginPage invite={Route.useSearch().invite} />;
}
