import { createFileRoute } from "@tanstack/react-router";

import { UtilitiesPage } from "@/features/utilities/utilities-page";

export const Route = createFileRoute("/_app/utilities/")({
  staticData: { title: "Water & electricity" },
  component: UtilitiesPage,
});
