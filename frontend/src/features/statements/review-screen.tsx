import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { NativeSelect } from "@/components/form";
import { EmptyState, Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { ViewSelect, type Views } from "@/components/view-select";
import { toBody } from "@/features/transactions";
import { formatCount } from "@/lib/format";
import { useFilters } from "@/stores/filters";
import { useMarkUnsaved } from "@/stores/unsaved";

import { useImportStatement } from "./api";
import { LineDialog } from "./line-dialog";
import { hasWork, importBody, itemsToShow, SHOW, type Show, toRows } from "./review";
import { ReviewSummary } from "./review-summary";
import { ReviewTable } from "./review-table";
import type { ReviewRow, StatementReview } from "./types";
import { UnitOptions } from "./unit-options";

const VIEWS = Object.fromEntries(
  Object.entries(SHOW).map(([key, label]) => [key, { label, keep: () => true }]),
) satisfies Views<ReviewRow>;

/** The lines read, to edit, remove and then import. */
export function ReviewScreen({ review }: { review: StatementReview }) {
  const account = review.payment_method!;
  const [rows, setRows] = useState(() => toRows(review));
  const [show, setShow] = useState<Show>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const importing = useImportStatement();
  const navigate = useNavigate();

  const done = useRef(false);
  const unsaved = hasWork(rows);
  useMarkUnsaved(unsaved);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved && !done.current,
    enableBeforeUnload: () => unsaved && !done.current,
    withResolver: true,
  });

  const change = (keys: string[], apply: (row: ReviewRow) => Partial<ReviewRow>) =>
    setRows((now) => now.map((row) => (keys.includes(row.key) ? { ...row, ...apply(row) } : row)));

  const items = itemsToShow(review.entries, rows, show);
  const kept = rows.filter((row) => row.kept).length;
  const edited = rows.find((row) => row.key === editing);

  const accept = () =>
    importing.mutate(importBody(account, rows, toBody), {
      onSuccess: () => {
        done.current = true;
        useFilters.getState().setRange(review.date_from, review.date_to);
        void navigate({ to: "/transactions" });
      },
    });

  return (
    <Page description="Check the lines. Nothing is saved until you import them.">
      <ReviewSummary review={review} rows={rows} />

      <div className="flex flex-wrap items-center gap-2">
        <ViewSelect
          views={VIEWS}
          value={show}
          onChange={(view) => {
            setShow(view as Show);
            setSelected([]);
          }}
        />
        {selected.length > 0 && (
          <>
            <span className="text-sm text-muted-foreground">{selected.length} selected</span>
            <NativeSelect
              className="w-auto"
              aria-label="Set unit of the selected lines"
              value="-"
              onChange={(e) =>
                change(selected, (row) => ({
                  form: { ...row.form, rental_unit: e.target.value },
                }))
              }
            >
              <option value="-" disabled>
                Set unit…
              </option>
              <UnitOptions />
            </NativeSelect>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                change(selected, () => ({ kept: false }));
                setSelected([]);
              }}
            >
              Remove
            </Button>
          </>
        )}
      </div>

      {items.length ? (
        <ReviewTable
          items={items}
          selected={selected}
          onSelected={setSelected}
          onEdit={setEditing}
          onChange={(key, next) => change([key], () => next)}
        />
      ) : (
        <EmptyState title="No lines to show">Choose another view under Show.</EmptyState>
      )}

      {importing.error && <p className="text-sm text-destructive">{importing.error.message}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => void navigate({ to: "/transactions" })}>
          Cancel
        </Button>
        {unsaved && (
          <Button disabled={importing.isPending} onClick={accept}>
            {importing.isPending
              ? "Saving…"
              : kept
                ? `Import ${formatCount(kept, "transaction")}`
                : "Finish"}
          </Button>
        )}
      </div>

      {edited && (
        <LineDialog
          key={edited.key}
          row={edited}
          account={account}
          onChange={(next) => change([edited.key], () => next)}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={blocker.status === "blocked"}
        onOpenChange={(open) => !open && blocker.reset?.()}
        title="Leave this review?"
        action="Leave"
        onConfirm={() => blocker.proceed?.()}
      >
        The review isn't saved. You'd have to upload the statement again.
      </ConfirmDialog>
    </Page>
  );
}
