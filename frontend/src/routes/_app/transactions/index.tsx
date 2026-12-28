import { createFileRoute } from "@tanstack/react-router";

import { TransactionsPage } from "@/features/transactions/transactions-page";

export const Route = createFileRoute("/_app/transactions/")({
  staticData: { title: "Expense tracking" },
  component: TransactionsPage,
});
