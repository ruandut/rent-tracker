import { createFileRoute } from "@tanstack/react-router";

import { MetersPage } from "@/features/meters/meters-page";

export const Route = createFileRoute("/_app/meters/")({
  staticData: { title: "Meters" },
  component: MetersPage,
});
