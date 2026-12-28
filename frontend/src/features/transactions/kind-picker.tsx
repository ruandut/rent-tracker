import { cn } from "@/lib/utils";

import type { TransactionKind } from "./types";

const KIND_LABELS: Record<TransactionKind, string> = {
  income: "Money in",
  expense: "Money out",
  transfer: "Transfer",
};

export function KindPicker({
  value,
  onChange,
}: {
  value: TransactionKind;
  onChange: (kind: TransactionKind) => void;
}) {
  return (
    <div
      className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
      role="radiogroup"
      aria-label="Direction"
    >
      {(["income", "expense", "transfer"] as const).map((kind) => (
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
