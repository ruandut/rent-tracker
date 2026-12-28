import { today } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { BillSummary } from "./types";

/** Whether the municipality has been paid; overdue once the due date passes with some owed. */
export function BillStatus({ bill, className }: { bill: BillSummary; className?: string }) {
  const settled = bill.status === "settled";
  const overdue = !settled && bill.due_date !== null && bill.due_date < today();
  const label = settled ? "Settled" : bill.status === "part_paid" ? "Part paid" : "Unsettled";
  return (
    <span
      className={cn(
        "inline-block shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        settled
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          : overdue
            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        className,
      )}
    >
      {overdue ? (bill.status === "part_paid" ? "Part paid, overdue" : "Overdue") : label}
    </span>
  );
}
