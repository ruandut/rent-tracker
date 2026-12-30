import { ListTable } from "@/components/page";
import { TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { EntryRow } from "./entry-row";
import { LineRow } from "./line-row";
import { useNames } from "./names";
import { canKeep, type Item } from "./review";
import type { ReviewRow } from "./types";

/** The ledger as it would be, in date order. */
export function ReviewTable({
  items,
  selected,
  onSelected,
  onEdit,
  onChange,
}: {
  items: Item[];
  /** The keys of the ticked lines. */
  selected: string[];
  onSelected: (keys: string[]) => void;
  onEdit: (key: string) => void;
  onChange: (key: string, change: Partial<ReviewRow>) => void;
}) {
  const names = useNames();
  const tickable = items.flatMap((item) =>
    "row" in item && canKeep(item.row) ? [item.row.key] : [],
  );
  return (
    <ListTable>
      <TableHeader>
        <TableRow>
          <TableHead className="hidden w-8 md:table-cell">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              aria-label="Select every line"
              checked={tickable.length > 0 && tickable.every((key) => selected.includes(key))}
              onChange={(e) => onSelected(e.target.checked ? tickable : [])}
            />
          </TableHead>
          <TableHead className="w-28">Date</TableHead>
          <TableHead>Description</TableHead>
          <TableHead className="hidden md:table-cell">Unit</TableHead>
          <TableHead className="hidden lg:table-cell">Beneficiary</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead className="hidden md:table-cell">
            <span className="sr-only">Remove or put back</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) =>
          "entry" in item ? (
            <EntryRow key={`entry-${item.entry.id}`} entry={item.entry} names={names} />
          ) : (
            <LineRow
              key={item.row.key}
              row={item.row}
              names={names}
              selected={selected.includes(item.row.key)}
              onSelect={(on) =>
                onSelected(
                  on ? [...selected, item.row.key] : selected.filter((key) => key !== item.row.key),
                )
              }
              onEdit={() => onEdit(item.row.key)}
              onChange={(change) => onChange(item.row.key, change)}
            />
          ),
        )}
      </TableBody>
    </ListTable>
  );
}
