import { NativeSelect } from "@/components/form";
import { Money } from "@/components/money";
import { flexCell } from "@/components/page";
import { TagPill } from "@/components/tag-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { Names } from "./names";
import { canKeep, statusOf } from "./review";
import type { Flag, ReviewRow } from "./types";
import { UnitOptions } from "./unit-options";

const FLAGS: Record<Flag, string> = {
  seen: "Seen before",
  duplicate: "Duplicate",
  possible_duplicate: "Possible duplicate",
  transfer: "Transfer?",
};

/** A statement line as it will look in the ledger. */
export function LineRow({
  row,
  names,
  selected,
  onSelect,
  onEdit,
  onChange,
}: {
  row: ReviewRow;
  names: Names;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onEdit: () => void;
  onChange: (change: Partial<ReviewRow>) => void;
}) {
  const { form, match } = row;
  const editable = canKeep(row);
  const status = statusOf(row);
  const struck = status === "removed" ? "line-through" : undefined;
  const name = `${form.description || "line"} on ${formatDate(form.date)}`;
  const transfer = form.kind === "transfer";
  const payee = transfer ? undefined : names.beneficiary(form.beneficiary);
  const detail =
    match && row.flag !== "seen"
      ? `Matches ${match.description || "an entry"} on ${formatDate(match.date)}`
      : transfer
        ? names.transfer(form.payment_method, form.transfer_to)
        : form.reference;

  return (
    <TableRow
      className={cn(editable && "cursor-pointer", status !== "new" && "text-muted-foreground")}
      onClick={editable ? onEdit : undefined}
    >
      <TableCell className="hidden w-8 md:table-cell" onClick={(e) => e.stopPropagation()}>
        {editable && (
          <input
            type="checkbox"
            className="size-4 accent-primary"
            aria-label={`Select ${name}`}
            checked={selected}
            onChange={(e) => onSelect(e.target.checked)}
          />
        )}
      </TableCell>
      <TableCell className={cn("w-28", struck)}>{formatDate(form.date)}</TableCell>
      <TableCell className={flexCell}>
        <div className={cn("truncate font-medium", struck)} title={row.bank_text}>
          {form.description || "No description"}
        </div>
        <div className="mt-1 flex h-5 items-center gap-1 overflow-hidden">
          {row.flag && (
            <Badge
              variant="outline"
              className={cn(row.flag !== "seen" && "text-amber-700 dark:text-amber-400")}
            >
              {FLAGS[row.flag]}
            </Badge>
          )}
          {!transfer &&
            names
              .tags(form.tags)
              .map((tag) => (
                <TagPill key={tag.id} name={tag.name} color={tag.color} className="shrink-0" />
              ))}
          <span className="truncate text-xs text-muted-foreground" title={detail}>
            {detail}
          </span>
        </div>
      </TableCell>
      <TableCell className="hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
        {transfer || !editable ? (
          (match?.rental_unit_name ?? "—")
        ) : (
          <NativeSelect
            className="w-36"
            aria-label={`Unit for ${name}`}
            disabled={status !== "new"}
            value={form.rental_unit}
            onChange={(e) => onChange({ form: { ...form, rental_unit: e.target.value } })}
          >
            <UnitOptions chosen={form.rental_unit} />
          </NativeSelect>
        )}
      </TableCell>
      <TableCell className="hidden max-w-36 truncate lg:table-cell">{payee ?? "—"}</TableCell>
      <TableCell className={cn("text-right font-medium", struck)}>
        <Money value={Number(form.amount)} kind={form.kind} />
      </TableCell>
      <TableCell
        className="hidden w-24 text-right md:table-cell"
        onClick={(e) => e.stopPropagation()}
      >
        {editable && (
          <Button variant="ghost" size="sm" onClick={() => onChange({ kept: !row.kept })}>
            {row.kept ? "Remove" : "Put back"}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
