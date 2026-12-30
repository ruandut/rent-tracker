import { createFileRoute } from "@tanstack/react-router";

import { ImportPage } from "@/features/statements/import-page";

export const Route = createFileRoute("/_app/transactions/import/")({
  staticData: { title: "Import statement" },
  component: ImportPage,
});
