import { swatchClass } from "@/components/tag-pill";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { Dashboard } from "./types";

/** What was spent under each tag, scaled to the biggest. */
export function TagBreakdown({ rows }: { rows: Dashboard["by_tag"] }) {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <ul className="grid gap-3">
      {rows.map((row) => (
        <li key={row.id} className="grid gap-1">
          <div className="flex justify-between text-sm">
            <span>{row.name}</span>
            <span className="tabular-nums text-muted-foreground">{formatMoney(row.total)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", swatchClass(row.color))}
              style={{ width: `${(row.total / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
