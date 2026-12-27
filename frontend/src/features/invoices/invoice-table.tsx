import { flexCell, ListTable } from "@/components/page";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney, formatMonth } from "@/lib/format";

import { DownloadInvoiceButton, EmailInvoiceButton } from "./invoice-actions";
import { EmailStatus, InvoiceStatus, KindChip } from "./invoice-status";
import { PaymentControl } from "./payment-control";
import type { Invoice } from "./types";

export function InvoiceTable({
  rows,
  onOpen,
}: {
  rows: Invoice[];
  onOpen: (invoice: Invoice) => void;
}) {
  return (
    <ListTable>
      <TableHeader>
        <TableRow>
          <TableHead className="hidden sm:table-cell">Number</TableHead>
          <TableHead>Month</TableHead>
          <TableHead>For</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="w-0">
            <span className="sr-only">Payment</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow
            key={row.id}
            className="cursor-pointer"
            title={
              row.kind === "bill"
                ? "Open the bill"
                : row.kind === "rent"
                  ? "Open the rent invoice"
                  : "Open the invoice"
            }
            onClick={() => onOpen(row)}
          >
            <TableCell className="hidden tabular-nums sm:table-cell">{row.number}</TableCell>
            <TableCell className="whitespace-nowrap">{formatMonth(row.period)}</TableCell>
            <TableCell className={flexCell}>
              <span className="font-medium">{row.rental_unit_name}</span>{" "}
              <span className="hidden sm:inline">
                <KindChip invoice={row} />
              </span>
              <span className="text-muted-foreground"> · </span>
              <InvoiceStatus invoice={row} />
              <span className="hidden lg:inline">
                {(row.emailed_at || row.email_error) && (
                  <span className="text-muted-foreground"> · </span>
                )}
                <EmailStatus invoice={row} />
              </span>
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatMoney(row.total)}
            </TableCell>
            <TableCell className="w-0 text-right whitespace-nowrap">
              <DownloadInvoiceButton invoice={row} />
              <EmailInvoiceButton invoice={row} />
              <PaymentControl invoice={row} compact />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </ListTable>
  );
}
