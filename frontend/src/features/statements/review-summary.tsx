import { CircleAlert, CircleCheck } from "lucide-react";

import { Stat } from "@/components/page";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { formatDate, formatMoney } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

import { compare, overlap } from "./review";
import type { ReviewRow, StatementReview } from "./types";

const AMBER = "text-amber-700 dark:text-amber-400";

/** What was read, whether it adds up, and how the ledger will compare with the bank. */
export function ReviewSummary({ review, rows }: { review: StatementReview; rows: ReviewRow[] }) {
  const methods = useAllPaymentMethods();
  const account = methods.data?.find((method) => method.id === review.payment_method);
  const { after, difference, before } = compare(review, rows);
  const { nothingNew, ignored } = overlap(rows);

  return (
    <section className="grid gap-4">
      <div className="grid gap-1 text-sm">
        <h2 className="font-medium break-words">{account?.name}</h2>
        <p className="text-muted-foreground">
          {formatDate(review.date_from)} – {formatDate(review.date_to)} · {review.template.name}
          {review.account_ending && ` · account ending ${review.account_ending}`}
        </p>
        {review.warning && (
          <p className={cn("flex gap-2", AMBER)}>
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            {review.warning}
          </p>
        )}
        <ul className="grid gap-1">
          {review.checks.map((check) => (
            <li key={check.label} className="flex gap-2">
              {check.ok ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
              )}
              <span className={check.ok ? undefined : "text-rose-700 dark:text-rose-300"}>
                {check.label}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Statement balance" value={formatMoney(review.closing_balance)} />
        <Stat label="Ledger after import" value={formatCents(after)} />
        <Stat
          label="Difference"
          value={<span className={difference ? AMBER : undefined}>{formatCents(difference)}</span>}
          hint={
            difference === 0
              ? "Matches the statement"
              : before !== 0
                ? `${formatCents(before)} of this was there before the statement starts.`
                : undefined
          }
        />
      </div>

      {nothingNew && <p className="font-medium">{nothingNew}</p>}
      {ignored && <p className="text-sm text-muted-foreground">{ignored}</p>}
    </section>
  );
}
