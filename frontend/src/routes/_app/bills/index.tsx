import { createFileRoute } from "@tanstack/react-router";

import { BillsPage } from "@/features/bills/bills-page";

export const Route = createFileRoute("/_app/bills/")({
  staticData: { title: "Municipal bills" },
  component: BillsPage,
});
