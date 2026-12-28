import { createFileRoute } from "@tanstack/react-router";

import { InvoiceTemplatesPage } from "@/features/invoice-templates/invoice-templates-page";

export const Route = createFileRoute("/_app/invoice-templates/")({
  staticData: { title: "Invoice templates" },
  component: InvoiceTemplatesPage,
});
