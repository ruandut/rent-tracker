import { createFileRoute } from "@tanstack/react-router";

import { UnitsPage } from "@/features/units/units-page";

export const Route = createFileRoute("/_app/units/")({
  staticData: { title: "Rental units" },
  component: UnitsPage,
});
