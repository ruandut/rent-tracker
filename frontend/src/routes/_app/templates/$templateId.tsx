import { createFileRoute } from "@tanstack/react-router";

import { TemplatePage } from "@/features/bill-templates/template-page";

export const Route = createFileRoute("/_app/templates/$templateId")({
  staticData: { title: "Edit template" },
  component: EditTemplate,
});

function EditTemplate() {
  return <TemplatePage id={Route.useParams().templateId} />;
}
