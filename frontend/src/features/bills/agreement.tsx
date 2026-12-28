import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Whether a sum, `difference` cents away from what the bill prints, agrees with it. */
export function Agreement({ difference, with: other }: { difference: number; with: string }) {
  return (
    <span
      className={cn(
        "ml-2 font-medium",
        difference === 0
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-rose-600 dark:text-rose-400",
      )}
    >
      {difference === 0
        ? `Matches ${other}`
        : `${formatCents(Math.abs(difference))} ${difference > 0 ? "over" : "short of"} ${other}`}
    </span>
  );
}
