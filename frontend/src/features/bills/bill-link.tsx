import { useNavigate } from "@tanstack/react-router";

import { Badge } from "@/components/ui/badge";

/** Opens a bill's page. */
export function useOpenBill() {
  const navigate = useNavigate();
  return (id: number) => void navigate({ to: "/bills/$billId", params: { billId: String(id) } });
}

/** On a row a municipal bill made. */
export function BillBadge() {
  return (
    <Badge
      variant="secondary"
      className="align-top"
      title="Comes from a municipal bill. Click to open the bill."
    >
      Bill
    </Badge>
  );
}
