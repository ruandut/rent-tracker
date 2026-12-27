import { CalendarCheck, ChevronDown, Link2, Undo2, Unlink } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate, formatMoney } from "@/lib/format";
import { formatCents, toCents } from "@/lib/money";
import { cn } from "@/lib/utils";

import { useUnlinkPayment, useUnsettleBill } from "./api";
import { BillStatus } from "./bill-status";
import { LinkPaymentsDialog } from "./link-payments-dialog";
import { SettleDialog } from "./settle-dialog";
import type { Bill } from "./types";

/** What the municipality is owed for this bill, and the ledger payments that went to it. */
export function BillPayments({ bill }: { bill: Bill }) {
  const [open, setOpen] = useState<"link" | "settle" | null>(null);
  const unlink = useUnlinkPayment();
  const unsettle = useUnsettleBill(bill.id);
  const settled = bill.status === "settled";
  const over = toCents(bill.amount_paid) - toCents(bill.amount_to_pay);
  const error = unlink.error ?? unsettle.error;

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 font-medium">
          Payments to the municipality <BillStatus bill={bill} />
        </h3>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen("link")}>
            <Link2 /> Link payments
          </Button>
          {(bill.settled_on || !settled) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm">
                  More <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => setOpen("settle")}>
                  <CalendarCheck /> {bill.settled_on ? "Change date" : "Mark settled"}
                </DropdownMenuItem>
                {bill.settled_on && (
                  <DropdownMenuItem disabled={unsettle.isPending} onClick={() => unsettle.mutate()}>
                    <Undo2 /> Mark unsettled
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Amount label="To pay" value={formatMoney(bill.amount_to_pay)} />
        <Amount label="Paid" value={formatMoney(bill.amount_paid)} />
        <Amount
          label="Still owed"
          value={formatMoney(bill.amount_owed)}
          className={bill.amount_owed > 0 ? "text-rose-600 dark:text-rose-400" : undefined}
        />
        <Amount label="Due" value={bill.due_date ? formatDate(bill.due_date) : "—"} />
      </dl>

      {bill.settled_on && (
        <p className="text-sm text-muted-foreground">
          Marked settled by hand on {formatDate(bill.settled_on)}.
        </p>
      )}
      {bill.payments.length > 0 && over > 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          The payments come to {formatCents(over)} more than the bill.
        </p>
      )}

      {bill.payments.length > 0 && (
        <ul className="grid">
          {bill.payments.map((payment) => (
            <li
              key={payment.id}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-t py-2 text-sm"
            >
              <div className="grid min-w-0">
                <span className="truncate font-medium">
                  {payment.description || "No description"}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {formatDate(payment.date)} · {payment.payment_method_name}
                </span>
              </div>
              <span className="text-right font-medium tabular-nums">
                {formatMoney(payment.amount)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Unlink the payment of ${formatDate(payment.date)}`}
                disabled={unlink.isPending}
                onClick={() => unlink.mutate({ bill: bill.id, payment: payment.id })}
              >
                <Unlink /> <span className="hidden sm:inline">Unlink</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-destructive">{error.message}</p>}

      {open === "link" && <LinkPaymentsDialog bill={bill} onClose={() => setOpen(null)} />}
      {open === "settle" && <SettleDialog bill={bill} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Amount({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate font-medium tabular-nums", className)}>{value}</dd>
    </div>
  );
}
