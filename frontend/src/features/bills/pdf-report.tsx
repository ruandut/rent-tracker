import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatMonth } from "@/lib/format";
import { cn } from "@/lib/utils";

import { MeterLinks } from "./meter-links";
import type { BillPdfDraft, BillPdfMeter } from "./types";

/** What reading the PDF found, and every check it ran on the numbers. */
export function PdfReport({
  file,
  draft,
  unitName,
  onLinked,
  onDismiss,
}: {
  file: string;
  draft: BillPdfDraft;
  /** The tab the lines still to be split went on, when there are others they could belong to. */
  unitName: string | null;
  onLinked: (meters: BillPdfMeter[]) => void;
  onDismiss: () => void;
}) {
  const allOk = draft.checks.every((check) => check.ok);
  return (
    <section
      className={cn(
        "grid gap-2 rounded-xl border p-4 text-sm",
        allOk ? "border-emerald-600/40" : "border-rose-600/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-medium break-words">
          Filled in from {file}
          <span className="block font-normal text-muted-foreground">
            Read as a {draft.format}. Nothing is saved yet. Check the lines against the bill, then
            save.
          </span>
        </h3>
        <Button type="button" variant="ghost" size="icon" aria-label="Hide" onClick={onDismiss}>
          <X />
        </Button>
      </div>
      {draft.existing_bill !== null && draft.period && (
        <p className="flex gap-2 text-amber-700 dark:text-amber-400">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            This account already has a bill for {formatMonth(draft.period)}, so saving another will
            be refused.{" "}
            <Link
              to="/bills/$billId"
              params={{ billId: String(draft.existing_bill) }}
              className="underline"
            >
              Open that one
            </Link>
          </span>
        </p>
      )}
      {draft.meters.length > 0 && <MeterLinks meters={draft.meters} onLinked={onLinked} />}
      <ul className="grid gap-1">
        {draft.checks.map((check) => (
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
        {[
          ...draft.notes,
          ...(unitName
            ? [
                `Every line to split went onto ${unitName}. Move the other units' shares to their tabs before saving.`,
              ]
            : []),
        ].map((note) => (
          <li key={note} className="flex gap-2 text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>{note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
