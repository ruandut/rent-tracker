import { cn } from "@/lib/utils";

import type { TransactionKind } from "./types";

const KIND_LABELS: Record<TransactionKind, string> = {
  income: "Money in",
  expense: "Money out",
  transfer: "Transfer",
};

const ALL: readonly TransactionKind[] = ["income", "expense", "transfer"];

export function KindPicker({
  value,
  kinds = ALL,
  onChange,
}: {
  value: TransactionKind;
  /** The directions to offer. */
  kinds?: readonly TransactionKind[];
  onChange: (kind: TransactionKind) => void;
}) {
  return (
    <div
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1"
      role="radiogroup"
      aria-label="Direction"
    >
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          role="radio"
          aria-checked={value === kind}
          onClick={() => onChange(kind)}
          className={cn(
            "rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors",
            value === kind && "bg-background text-foreground shadow-sm",
            value === kind && kind === "income" && "text-emerald-600 dark:text-emerald-400",
            value === kind && kind === "expense" && "text-rose-600 dark:text-rose-400",
          )}
        >
          {KIND_LABELS[kind]}
        </button>
      ))}
    </div>
  );
}
