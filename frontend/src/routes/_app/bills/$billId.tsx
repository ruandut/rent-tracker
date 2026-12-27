import { createFileRoute } from "@tanstack/react-router";

import { BillPage } from "@/features/bills/bill-page";

export const Route = createFileRoute("/_app/bills/$billId")({
  staticData: { title: "Edit bill" },
  component: EditBill,
});

function EditBill() {
  return <BillPage id={Route.useParams().billId} />;
}
