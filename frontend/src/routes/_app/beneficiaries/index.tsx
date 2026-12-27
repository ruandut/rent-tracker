import { createFileRoute } from "@tanstack/react-router";

import { BeneficiariesPage } from "@/features/beneficiaries/beneficiaries-page";

export const Route = createFileRoute("/_app/beneficiaries/")({
  staticData: { title: "Beneficiaries" },
  component: BeneficiariesPage,
});
