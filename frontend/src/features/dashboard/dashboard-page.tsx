import { Link } from "@tanstack/react-router";

import { EmptyState, Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterBar } from "@/features/filters";
import { PAYMENT_METHOD_KINDS } from "@/features/payment-methods/types";
import { TransactionTable } from "@/features/transactions";
import { formatMoney } from "@/lib/format";

import { useDashboard } from "./api";
import { BalanceStats } from "./balance-stats";
import { MonthlyBars } from "./monthly-bars";
import { TagBreakdown } from "./tag-breakdown";

export function DashboardPage() {
  const { data, error } = useDashboard();

  if (!data && error) {
    return (
      <Page filters={<FilterBar />}>
        <EmptyState title="Couldn't load this">{error.message}</EmptyState>
      </Page>
    );
  }
  if (!data) {
    return (
      <Page filters={<FilterBar />}>
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </Page>
    );
  }

  return (
    <Page filters={<FilterBar />} description="Where the rental money is, and where it went.">
      <BalanceStats data={data} />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border p-4 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-medium">In vs out per month</h3>
            <p className="text-sm text-muted-foreground">
              Selected period:{" "}
              <span className="text-emerald-600 dark:text-emerald-400">
                {formatMoney(data.range.income)}
              </span>
              {" in · "}
              <span className="text-rose-600 dark:text-rose-400">
                {formatMoney(data.range.expense)}
              </span>
              {" out · net "}
              <span className="font-medium text-foreground">{formatMoney(data.range.net)}</span>
            </p>
          </div>
          <MonthlyBars rows={data.monthly} />
        </section>

        <section className="rounded-xl border p-4">
          <h3 className="mb-4 font-medium">Spending by tag</h3>
          {data.by_tag.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tagged expenses in this period.</p>
          ) : (
            <TagBreakdown rows={data.by_tag} />
          )}
        </section>
      </div>

      <section className="grid gap-3">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Recent activity</h3>
          <Button variant="outline" size="sm" asChild>
            <Link to="/transactions">View all</Link>
          </Button>
        </div>
        {data.recent.length === 0 ? (
          <EmptyState title="Nothing in this period">
            Log income or an expense to get started.
          </EmptyState>
        ) : (
          <TransactionTable rows={data.recent} compact />
        )}
      </section>

      {data.accounts.length === 0 && (
        <EmptyState title="No payment methods yet">
          Add your rental bank account under{" "}
          <Link to="/payment-methods" className="underline">
            Payment methods
          </Link>{" "}
          ({Object.values(PAYMENT_METHOD_KINDS).slice(0, 2).join(", ").toLowerCase()}…).
        </EmptyState>
      )}
    </Page>
  );
}
