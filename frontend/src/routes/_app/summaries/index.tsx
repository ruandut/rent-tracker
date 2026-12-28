import { createFileRoute } from "@tanstack/react-router";

import { SummariesPage } from "@/features/summaries/summaries-page";

export const Route = createFileRoute("/_app/summaries/")({
  staticData: { title: "Summaries" },
  component: SummariesPage,
});
