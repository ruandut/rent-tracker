import { createFileRoute } from "@tanstack/react-router";

import { StatementTemplatesPage } from "@/features/statement-templates/statement-templates-page";

export const Route = createFileRoute("/_app/statement-templates/")({
  staticData: { title: "Statement templates" },
  component: StatementTemplatesPage,
});
