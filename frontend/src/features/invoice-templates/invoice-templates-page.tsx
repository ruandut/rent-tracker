import { Plus } from "lucide-react";

import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAllUnits } from "@/features/units/api";

import { useInvoiceTemplates } from "./api";
import { InvoiceTemplateDialog, useInvoiceTemplateDialog } from "./invoice-template-dialog";

export function InvoiceTemplatesPage() {
  const query = useInvoiceTemplates();
  const units = useAllUnits();
  const dialog = useInvoiceTemplateDialog();

  const rows = query.data;
  const unitName = (id: number) => units.data?.find((unit) => unit.id === id)?.name ?? "?";

  return (
    <Page
      description="What each unit's invoice PDFs say about who they're from and where to pay. Units without a template, and the owner's invoices, use the default."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> New template
        </Button>
      }
    >
      <ListState query={query} rows={rows} empty={<EmptyState title="No invoice templates yet" />}>
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead>
                <TableHead className="hidden sm:table-cell">Units</TableHead>
                <TableHead className="text-right">Pays into</TableHead>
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
                    {row.name}{" "}
                    {row.is_default && (
                      <Badge variant="secondary" className="align-top">
                        Default
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground sm:table-cell">
                    {row.rental_units.length
                      ? row.rental_units.map(unitName).join(", ")
                      : row.is_default
                        ? "Every other unit, and the owner"
                        : "—"}
                  </TableCell>
                  <TableCell className="max-w-40 truncate text-right">
                    {row.has_payment_details ? (
                      `${row.bank_name} · ••${row.account_number.slice(-4)}`
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">No bank details</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      <InvoiceTemplateDialog dialog={dialog} />
    </Page>
  );
}
