import { createFileRoute } from "@tanstack/react-router";

import { ChargesPage } from "@/features/charges/charges-page";

export const Route = createFileRoute("/_app/charges/")({
  staticData: { title: "Rates & taxes" },
  component: ChargesPage,
});
