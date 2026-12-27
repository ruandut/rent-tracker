import { formatMonth, formatMonthShort, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { UTILITY_UNITS, type UtilityKind, type UtilityReading } from "./types";

/** Usage per month (summed across the units in view), oldest first. */
export function UsageBars({ rows, kind }: { rows: UtilityReading[]; kind: UtilityKind }) {
  const byMonth = new Map<string, number>();
  for (const row of rows)
    byMonth.set(row.period, (byMonth.get(row.period) ?? 0) + (row.usage ?? 0));
  const months = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(...months.map(([, v]) => v), 1);
  const color = kind === "water" ? "bg-sky-500" : "bg-amber-500";

  return (
    <section className="rounded-xl border p-4">
      <h3 className="mb-4 font-medium">Usage per month</h3>
      <div className="flex h-40 items-end gap-2 overflow-x-auto">
        {months.map(([month, value]) => (
          <div
            key={month}
            className="flex h-full min-w-9 flex-1 flex-col items-center justify-end gap-1"
          >
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {Math.round(value)}
            </span>
            <div
              className={cn("w-full max-w-8 rounded-t-sm", color)}
              style={{ height: `${(value / max) * 75}%` }}
              title={`${formatMonth(month)}: ${formatNumber(value)} ${UTILITY_UNITS[kind]}`}
            />
            <span className="text-[11px] whitespace-nowrap text-muted-foreground">
              {formatMonthShort(month)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
