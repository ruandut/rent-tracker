import { formatMoney, formatMonthShort } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { Dashboard } from "./types";

/** Paired bars per month, scaled to the biggest value in view. Plain divs: no chart library. */
export function MonthlyBars({ rows }: { rows: Dashboard["monthly"] }) {
  if (rows.length === 0)
    return <p className="text-sm text-muted-foreground">No transactions in this period.</p>;
  const max = Math.max(...rows.flatMap((r) => [r.income, r.expense]), 1);
  return (
    <div className="grid gap-3">
      <div className="flex h-48 items-end gap-2 overflow-x-auto pb-1">
        {rows.map((row) => (
          <div key={row.month} className="flex min-w-10 flex-1 flex-col items-center gap-1">
            <div className="flex h-40 w-full items-end justify-center gap-0.5">
              <Bar
                value={row.income}
                max={max}
                className="bg-emerald-500"
                label={`In ${formatMoney(row.income)}`}
              />
              <Bar
                value={row.expense}
                max={max}
                className="bg-rose-500"
                label={`Out ${formatMoney(row.expense)}`}
              />
            </div>
            <span className="text-[11px] whitespace-nowrap text-muted-foreground">
              {formatMonthShort(row.month)}
            </span>
          </div>
        ))}
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-emerald-500" /> In
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-rose-500" /> Out
        </span>
      </div>
    </div>
  );
}

function Bar({
  value,
  max,
  className,
  label,
}: {
  value: number;
  max: number;
  className: string;
  label: string;
}) {
  return (
    <div
      title={label}
      className={cn("w-full max-w-4 rounded-t-sm transition-[height]", className)}
      style={{ height: `${Math.max((value / max) * 100, value > 0 ? 2 : 0)}%` }}
    />
  );
}
