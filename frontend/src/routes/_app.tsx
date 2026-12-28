import { createFileRoute, redirect } from "@tanstack/react-router";

import { AppLayout } from "@/features/shell/app-layout";
import { isLoggedIn } from "@/stores/auth";

// Pathless layout: every signed-in page renders inside the sidebar, under the shared filters.
export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    if (!(await isLoggedIn())) throw redirect({ to: "/login" });
  },
  component: AppLayout,
});
