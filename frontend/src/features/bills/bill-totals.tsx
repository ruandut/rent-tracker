import { formatCount } from "@/lib/format";
import { formatCents } from "@/lib/money";

import { Agreement } from "./agreement";
import { type BillForm, billTotals } from "./bill-form";

/** What the lines come to, and whether that's what the bill prints. */
export function BillTotals({ form }: { form: BillForm }) {
  const { lines, month, monthOff, withJournals, dueOff } = billTotals(form);
  return (
    <>
      <span className="font-medium tabular-nums">{formatCents(month)}</span>{" "}
      <span className="text-muted-foreground">
        from {formatCount(lines, "line")} across {formatCount(form.units.length, "tab")}
      </span>
      {monthOff !== null && <Agreement difference={monthOff} with="the bill" />}
      {withJournals !== null && (
        <span className="block sm:inline">
          <span className="text-muted-foreground sm:ml-3">With journals </span>
          <span className="font-medium tabular-nums">{formatCents(withJournals)}</span>
          {dueOff !== null && <Agreement difference={dueOff} with="the amount due" />}
        </span>
      )}
    </>
  );
}
