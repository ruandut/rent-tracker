import { ListTable } from "@/components/page";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney, formatMonth, formatNumber } from "@/lib/format";

import { useOpenBill } from "./bill-link";
import { BillStatus } from "./bill-status";
import type { BillService, BillSummary } from "./types";

const usageText = (services: Record<string, BillService>) =>
  Object.values(services)
    .filter((service) => service.usage !== null)
    .map((service) => `${formatNumber(service.usage ?? 0)} ${service.usage_unit}`.trim())
    .join(", ") || "—";

export function BillsTable({ rows }: { rows: BillSummary[] }) {
  const openBill = useOpenBill();
  // Bills on different templates can have different services, so the columns follow the rows.
  const services = [...new Set(rows.flatMap((row) => Object.keys(row.services)))];
  return (
    <ListTable>
      <TableHeader>
        <TableRow>
          <TableHead>Month</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="hidden sm:table-cell">Units</TableHead>
          {services.map((service) => (
            <TableHead key={service} className="hidden text-right lg:table-cell">
              {service}
            </TableHead>
          ))}
          <TableHead className="hidden text-right sm:table-cell">Usage</TableHead>
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id} className="cursor-pointer" onClick={() => openBill(row.id)}>
            <TableCell>{formatMonth(row.period)}</TableCell>
            <TableCell>
              <BillStatus bill={row} />
            </TableCell>
            <TableCell className="hidden max-w-40 truncate sm:table-cell">
              {row.units.map((unit) => unit.rental_unit_name).join(", ")}
            </TableCell>
            {services.map((service) => (
              <TableCell key={service} className="hidden text-right tabular-nums lg:table-cell">
                {row.services[service] ? formatMoney(row.services[service].total) : "—"}
              </TableCell>
            ))}
            <TableCell className="hidden text-right tabular-nums sm:table-cell">
              {usageText(row.services)}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatMoney(row.total)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </ListTable>
  );
}
