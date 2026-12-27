import { createFileRoute } from "@tanstack/react-router";

import { RegisterPage } from "@/features/auth/register-page";

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): { invite?: string } =>
    typeof search.invite === "string" ? { invite: search.invite } : {},
  component: Register,
});

function Register() {
  return <RegisterPage invite={Route.useSearch().invite} />;
}
