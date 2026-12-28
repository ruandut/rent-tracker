import { createFileRoute } from "@tanstack/react-router";

import { NewBillPage } from "@/features/bills/new-bill-page";

export const Route = createFileRoute("/_app/bills/new")({
  staticData: { title: "Log bill" },
  validateSearch: (search): { template?: number } => ({
    template: Number.isInteger(search.template) ? (search.template as number) : undefined,
  }),
  component: NewBill,
});

function NewBill() {
  return <NewBillPage chosen={Route.useSearch().template} />;
}
