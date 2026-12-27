import { createFileRoute } from "@tanstack/react-router";

import { TemplatesPage } from "@/features/bill-templates/templates-page";

export const Route = createFileRoute("/_app/templates/")({
  staticData: { title: "Municipal template builder" },
  component: TemplatesPage,
});
