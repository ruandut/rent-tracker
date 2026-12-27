import { Lock, Plus } from "lucide-react";

import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { TagPill } from "@/components/tag-pill";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { useTags } from "./api";
import { TagDialog, useTagDialog } from "./tag-dialog";

export function TagsPage() {
  const query = useTags();
  const rows = query.data;
  const dialog = useTagDialog();

  return (
    <Page
      filters={<FilterBar />}
      description="Label transactions to see where the money goes. Totals follow the filters."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add tag
        </Button>
      }
    >
      <ListState
        query={query}
        rows={rows}
        skeletonRows={4}
        empty={<EmptyState title="No tags yet" />}
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Tag</TableHead>
                <TableHead className="text-right">Transactions</TableHead>
                <TableHead className="text-right">Spent</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={flexCell}>
                    <span className="flex items-center gap-2">
                      <TagPill name={row.name} color={row.color} />
                      {row.is_system && (
                        <span title="System tag: can be renamed, not deleted">
                          <Lock className="size-3.5 text-muted-foreground" />
                        </span>
                      )}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                  <TableCell className="text-right">
                    <Money value={row.total} kind="expense" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      <TagDialog dialog={dialog} />
    </Page>
  );
}
