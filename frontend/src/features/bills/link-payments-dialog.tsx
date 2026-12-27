import { Search } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { FormDialog } from "@/components/form-dialog";
import { Input } from "@/components/ui/input";
import { formatDate, formatMoney, formatMonth } from "@/lib/format";
import { formatCents, sumCents, toCents } from "@/lib/money";

import { useLinkPayments, useOfferedPayments } from "./api";
import type { Bill, OfferedPayment } from "./types";

type Ticked = { payment: OfferedPayment; amount: string };

/** Ticks any number of outgoing payments, each with how much of it went to this bill. */
export function LinkPaymentsDialog({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [ticked, setTicked] = useState<Ticked[]>([]);
  const offered = useOfferedPayments(bill.id, q);
  const link = useLinkPayments();
  const chosen = sumCents(ticked, (row) => row.amount);
  // Against the payments alone, so a bill marked settled by hand can still have them linked.
  const remaining = toCents(bill.amount_to_pay) - toCents(bill.amount_paid) - chosen;
  const isTicked = (id: number) => ticked.some((row) => row.payment.id === id);
  // Ticked payments stay in view when the search moves on.
  const rows = [
    ...ticked.map((row) => row.payment).filter((p) => !offered.data?.some((o) => o.id === p.id)),
    ...(offered.data ?? []),
  ];

  const toggle = (payment: OfferedPayment) => {
    if (isTicked(payment.id)) {
      setTicked(ticked.filter((row) => row.payment.id !== payment.id));
      return;
    }
    // As much as the bill still needs, or everything left of the payment.
    const left = toCents(payment.left);
    const amount = remaining > 0 ? Math.min(remaining, left) : left;
    setTicked([...ticked, { payment, amount: (amount / 100).toFixed(2) }]);
  };
  const setAmount = (id: number, amount: string) =>
    setTicked((now) => now.map((row) => (row.payment.id === id ? { ...row, amount } : row)));

  return (
    <FormDialog
      className="sm:max-w-lg"
      onOpenChange={(open) => !open && onClose()}
      title="Link payments to this bill"
      description={`Tick every outgoing payment that went to the municipality for ${formatMonth(bill.period)}. Search to find ones further from the due date.`}
      submit={
        link.isPending
          ? "Linking…"
          : ticked.length > 1
            ? `Link ${ticked.length} payments`
            : "Link payment"
      }
      pending={link.isPending}
      disabled={!ticked.length}
      error={link.error?.message}
      onSubmit={() =>
        link.mutate(
          {
            bill: bill.id,
            payments: ticked.map(({ payment, amount }) => ({ transaction: payment.id, amount })),
          },
          { onSuccess: onClose },
        )
      }
    >
      <div className="relative">
        <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
        <Input
          aria-label="Search payments"
          placeholder="Search description, reference or beneficiary"
          className="pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      </div>
      <ul className="grid max-h-80 overflow-y-auto rounded-lg border">
        {rows.map((payment) => {
          const row = ticked.find(({ payment: p }) => p.id === payment.id);
          return (
            <li
              key={payment.id}
              className="grid h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t px-3 text-sm first:border-t-0"
            >
              <label className="flex min-w-0 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={isTicked(payment.id)}
                  onChange={() => toggle(payment)}
                />
                <span className="grid min-w-0">
                  <span className="truncate font-medium">
                    {payment.description || "No description"}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {formatDate(payment.date)} · {payment.payment_method_name}
                  </span>
                </span>
              </label>
              {row ? (
                <Input
                  aria-label={`Amount of the ${formatDate(payment.date)} payment`}
                  className="w-28 text-right tabular-nums"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  max={payment.left}
                  required
                  value={row.amount}
                  onChange={(e) => setAmount(payment.id, e.target.value)}
                />
              ) : (
                <span className="grid text-right tabular-nums">
                  <span className="font-medium">{formatMoney(payment.left)}</span>
                  {payment.left < payment.amount && (
                    <span className="text-xs text-muted-foreground">
                      left of {formatMoney(payment.amount)}
                    </span>
                  )}
                </span>
              )}
            </li>
          );
        })}
        {rows.length === 0 && (
          <li className="p-4 text-center text-sm text-muted-foreground">
            {offered.isPending
              ? "Loading…"
              : (offered.error?.message ??
                (q ? "No outgoing payments match" : "No outgoing payments near the due date"))}
          </li>
        )}
      </ul>
      <p className="text-sm" aria-live="polite">
        <span className="text-muted-foreground">
          {remaining < 0 ? "More than the bill by " : "Still owed after this "}
        </span>
        <span className="font-medium tabular-nums">{formatCents(Math.abs(remaining))}</span>
      </p>
    </FormDialog>
  );
}
