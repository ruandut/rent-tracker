import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { Table } from "@/components/ui/table";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** A screen's body. The header above it shows the route's name; `filters` is for the filter bar. */
export function Page({
  description,
  actions,
  filters,
  children,
}: {
  description?: string;
  actions?: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 p-4 md:p-6">
      {(description || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
          {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {filters}
      {children}
    </div>
  );
}

/**
 * For a table's main text column: takes the row's spare width and ellipsizes. A table cell only
 * truncates with a max-width set, and max-w-0 with w-full means "whatever space is left".
 */
export const flexCell = "w-full max-w-0 truncate";

/** A list's table, in the border every list has. */
export function ListTable({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border">
      <Table>{children}</Table>
    </div>
  );
}

type Loaded = { isPending: boolean; error: Error | null };

/**
 * A list in whichever state it's in: loading, failed, empty, or its rows. `rows` stays set while
 * a changed filter loads, so the old rows stay on screen until the new ones land.
 */
export function ListState<T>({
  query,
  rows,
  skeletonRows,
  empty,
  children,
}: {
  query: Loaded;
  rows: T[] | undefined;
  skeletonRows?: number;
  empty: ReactNode;
  children: (rows: T[]) => ReactNode;
}) {
  if (rows?.length) return children(rows);
  if (rows) return empty;
  if (query.error) return <EmptyState title="Couldn't load this">{query.error.message}</EmptyState>;
  return <TableSkeleton rows={skeletonRows} />;
}

/** Where a page about one record would be, while it loads or when it can't be shown. */
export function RecordState({ query, missing }: { query: Loaded; missing: string }) {
  const gone = query.error instanceof ApiError && query.error.status === 404;
  return (
    <div className="p-4 md:p-6">
      {query.error ? (
        <EmptyState title={gone ? missing : "Couldn't load this"}>
          {!gone && query.error.message}
        </EmptyState>
      ) : (
        <TableSkeleton />
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed p-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="grid gap-2 rounded-xl border p-4">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

/** A labelled number tile. `tone` colours the value for money in (positive) or out (negative). */
export function Stat({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "in" | "out";
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        {label}
        {icon}
      </div>
      <div
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums tracking-tight",
          tone === "in" && "text-emerald-600 dark:text-emerald-400",
          tone === "out" && "text-rose-600 dark:text-rose-400",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
