import { createFileRoute } from "@tanstack/react-router";

import { RealmsPage } from "@/features/realms/realms-page";

export const Route = createFileRoute("/_app/realms/")({
  staticData: { title: "Realms" },
  validateSearch: (search: Record<string, unknown>): { create?: boolean } =>
    search.create ? { create: true } : {},
  component: Realms,
});

function Realms() {
  return <RealmsPage create={!!Route.useSearch().create} />;
}
