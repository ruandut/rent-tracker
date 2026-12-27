import { createFileRoute } from "@tanstack/react-router";

import { NewTemplatePage } from "@/features/bill-templates/new-template-page";

export const Route = createFileRoute("/_app/templates/new")({
  staticData: { title: "New template" },
  validateSearch: (search): { from?: number } => ({
    from: Number.isInteger(search.from) ? (search.from as number) : undefined,
  }),
  component: NewTemplate,
});

function NewTemplate() {
  return <NewTemplatePage from={Route.useSearch().from} />;
}
