import { Money } from "@/components/money";
import { flexCell } from "@/components/page";
import { TagPill } from "@/components/tag-pill";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import type { Transaction } from "@/features/transactions/types";
import { formatDate } from "@/lib/format";

import type { Names } from "./names";

/** An entry the ledger already has in the statement's dates. */
export function EntryRow({ entry, names }: { entry: Transaction; names: Names }) {
  return (
    <TableRow className="text-muted-foreground">
      <TableCell className="hidden w-8 md:table-cell" />
      <TableCell className="w-28">{formatDate(entry.date)}</TableCell>
      <TableCell className={flexCell}>
        <div className="truncate" title={entry.description || undefined}>
          {entry.description || "No description"}
        </div>
        <div className="mt-1 flex h-5 items-center gap-1 overflow-hidden">
          <Badge variant="secondary">In ledger</Badge>
          {names.tags(entry.tags).map((tag) => (
            <TagPill key={tag.id} name={tag.name} color={tag.color} className="shrink-0" />
          ))}
          <span className="truncate text-xs">
            {entry.kind === "transfer"
              ? `${entry.payment_method_name} → ${entry.transfer_to_name}`
              : entry.reference}
          </span>
        </div>
      </TableCell>
      <TableCell className="hidden max-w-36 truncate md:table-cell">
        {entry.rental_unit_name ?? "—"}
      </TableCell>
      <TableCell className="hidden max-w-36 truncate lg:table-cell">
        {entry.beneficiary_name ?? "—"}
      </TableCell>
      <TableCell className="text-right">
        <Money value={entry.amount} kind={entry.kind} />
      </TableCell>
      <TableCell className="hidden md:table-cell" />
    </TableRow>
  );
}
