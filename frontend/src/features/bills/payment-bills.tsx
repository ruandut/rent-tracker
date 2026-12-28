import { Link2, Unlink } from "lucide-react";
import { useState } from "react";

import { NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import type { Transaction } from "@/features/transactions/types";
import { formatMoney, formatMonth } from "@/lib/format";
import { formatCents, sumCents, toCents } from "@/lib/money";

import { useBillsPaidBy, useLinkPayments, useUnlinkPayment, useUnsettledBills } from "./api";
import type { BillSummary } from "./types";

/** On an outgoing payment: the municipal bills it went to, and a picker to link it to another. */
export function PaymentBills({ transaction }: { transaction: Transaction }) {
  const [picked, setPicked] = useState("");
  const linked = useBillsPaidBy(transaction.id);
  const owing = useUnsettledBills();
  const link = useLinkPayments();
  const unlink = useUnlinkPayment();
  const parts = (linked.data ?? []).flatMap((bill) =>
    bill.payments
      .filter((payment) => payment.transaction === transaction.id)
      .map((payment) => ({ bill, payment })),
  );
  const left = toCents(transaction.amount) - sumCents(parts, ({ payment }) => payment.amount);
  const choices = owing.data?.filter((bill) => !parts.some((part) => part.bill.id === bill.id));
  const error = link.error ?? unlink.error ?? linked.error;
  const name = (bill: BillSummary) => `${formatMonth(bill.period)} · ${bill.account_number}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      <span className="text-sm font-medium">Municipal bill</span>
      {parts.map(({ bill, payment }) => (
        <div
          key={payment.id}
          className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 text-sm"
        >
          <span className="truncate">{name(bill)}</span>
          <span className="tabular-nums">{formatMoney(payment.amount)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Unlink from the ${formatMonth(bill.period)} bill`}
            title="Unlink"
            disabled={unlink.isPending}
            onClick={() => unlink.mutate({ bill: bill.id, payment: payment.id })}
          >
            <Unlink />
          </Button>
        </div>
      ))}
      {linked.isSuccess && left > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <NativeSelect
            aria-label="Municipal bill to link"
            value={picked}
            onChange={(e) => setPicked(e.target.value)}
          >
            <option value="">
              {owing.isPending
                ? "Loading…"
                : choices?.length
                  ? "Not for a municipal bill"
                  : "No unsettled bills"}
            </option>
            {choices?.map((bill) => (
              <option key={bill.id} value={bill.id}>
                {name(bill)} · {formatMoney(bill.amount_owed)} owed
              </option>
            ))}
          </NativeSelect>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            disabled={!picked || link.isPending}
            onClick={() =>
              link.mutate(
                { bill: Number(picked), payments: [{ transaction: transaction.id }] },
                { onSuccess: () => setPicked("") },
              )
            }
          >
            <Link2 /> Link
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {parts.length > 0 && left > 0 ? `${formatCents(left)} of this payment isn't linked. ` : ""}
        Linking saves straight away.
      </p>
      {error && <p className="text-sm text-destructive">{error.message}</p>}
    </div>
  );
}
