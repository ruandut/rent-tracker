import { RecordState } from "@/components/page";

import { useBill } from "./api";
import { BillEditor } from "./bill-editor";
import { toForm } from "./bill-form";

export function BillPage({ id }: { id: string }) {
  const { data: bill, ...query } = useBill(id);
  if (!bill) return <RecordState query={query} missing="This bill doesn't exist" />;
  return <BillEditor key={bill.id} bill={bill} layout={bill.layout} initial={toForm(bill)} />;
}
