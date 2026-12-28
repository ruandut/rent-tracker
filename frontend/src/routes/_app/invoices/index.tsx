import { createFileRoute } from "@tanstack/react-router";

import { InvoicesPage } from "@/features/invoices/invoices-page";

export const Route = createFileRoute("/_app/invoices/")({
  staticData: { title: "Invoices" },
  component: InvoicesPage,
});
