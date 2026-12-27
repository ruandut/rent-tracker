import { Plus } from "lucide-react";

import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { useBeneficiaries } from "./api";
import { BeneficiaryDialog, useBeneficiaryDialog } from "./beneficiary-dialog";

export function BeneficiariesPage() {
  const query = useBeneficiaries();
  const rows = query.data;
  const dialog = useBeneficiaryDialog();

  return (
    <Page
      filters={<FilterBar />}
      description="People payments go to, like a share of the rent. Totals follow the filters."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add beneficiary
        </Button>
      }
    >
      <ListState
        query={query}
        rows={rows}
        skeletonRows={3}
        empty={<EmptyState title="No beneficiaries yet">Add someone you pay out to.</EmptyState>}
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden sm:table-cell">Relationship</TableHead>
                <TableHead className="text-right">Payments</TableHead>
                <TableHead className="text-right">Paid to them</TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  Received from them
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={`${flexCell} font-medium`}>{row.name}</TableCell>
                  <TableCell className="hidden max-w-48 truncate text-muted-foreground sm:table-cell">
                    {row.relationship || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                  <TableCell className="text-right">
                    <Money value={row.paid} kind="expense" />
                  </TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    <Money value={row.received} kind="income" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      <BeneficiaryDialog dialog={dialog} />
    </Page>
  );
}
