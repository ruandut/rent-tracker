import { formatDate, formatMoney } from "@/lib/format";

import type { Invoice } from "./types";

/** What an invoice charges, line by line. */
export function InvoiceLines({ invoice }: { invoice: Invoice }) {
  return (
    <div className="mb-3 ml-9 grid gap-1 rounded-lg bg-muted/50 p-3 text-sm">
      {invoice.lines.map((line, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <span className="truncate">
            <span className="text-muted-foreground">
              {line.group ? `${line.group} · ` : ""}
              {line.section} ·{" "}
            </span>
            {line.description || "—"}
            <span className="text-muted-foreground">
              {line.meter_number && ` · ${line.meter_number}`}
              {line.usage && ` · ${line.usage} ${line.usage_unit}`}
              {line.charged_on && ` · ${formatDate(line.charged_on)}`}
            </span>
          </span>
          <span className="text-right tabular-nums">{formatMoney(Number(line.total))}</span>
        </div>
      ))}
      <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t pt-1 text-muted-foreground">
        <span>Of which VAT</span>
        <span className="text-right tabular-nums">{formatMoney(invoice.vat)}</span>
      </div>
    </div>
  );
}
