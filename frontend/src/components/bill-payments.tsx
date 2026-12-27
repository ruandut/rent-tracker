import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { CalendarCheck, ChevronDown, Link2, Search, Undo2, Unlink } from "lucide-react";
import { useDeferredValue, useState, type FormEvent, type SyntheticEvent } from "react";
import { toast } from "sonner";

import { Field, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { formatDate, formatMoney, formatMonth, today } from "@/lib/format";
import type { Bill, BillSummary, OfferedPayment, Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

const cents = (value: number | string) => Math.round(Number(value) * 100);
const rand = (value: number) => formatMoney(value / 100);

/** Every payment and settlement call answers with the bill as it is now. */
function useBillChange<Vars>(change: (vars: Vars) => Promise<Bill>, done: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (bill) => {
      toast.success(done);
      showBill(queryClient, bill);
    },
  });
}

function showBill(queryClient: QueryClient, bill: Bill) {
  // The bill's page keeps its unsaved edits: the editor only reads the form from the first load.
  queryClient.setQueryData(["bills", "detail", String(bill.id)], bill);
  void queryClient.invalidateQueries({ queryKey: ["bills"] });
}

const linkPayments = (bill: number, payments: { transaction: number; amount?: string }[]) =>
  api<Bill>(`/api/bills/${bill}/payments/`, {
    method: "POST",
    body: JSON.stringify({ payments }),
  });

const unlinkPayment = (bill: number, payment: number) =>
  api<Bill>(`/api/bills/${bill}/payments/${payment}/`, { method: "DELETE" });

/** Whether the municipality has been paid; overdue once the due date passes with some owed. */
export function BillStatus({ bill, className }: { bill: BillSummary; className?: string }) {
  const settled = bill.status === "settled";
  const overdue = !settled && bill.due_date !== null && bill.due_date < today();
  const label = settled ? "Settled" : bill.status === "part_paid" ? "Part paid" : "Unsettled";
  return (
    <span
      className={cn(
        "inline-block shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        settled
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          : overdue
            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        className,
      )}
    >
      {overdue ? (bill.status === "part_paid" ? "Part paid, overdue" : "Overdue") : label}
    </span>
  );
}

/** What the municipality is owed for this bill, and the ledger payments that went to it. */
export function BillPayments({ bill }: { bill: Bill }) {
  const [open, setOpen] = useState<"link" | "settle" | null>(null);
  const unlink = useBillChange(
    (payment: number) => unlinkPayment(bill.id, payment),
    "Payment unlinked",
  );
  const unsettle = useBillChange(
    () => api<Bill>(`/api/bills/${bill.id}/unsettle/`, { method: "POST" }),
    "Bill no longer marked settled",
  );
  const settled = bill.status === "settled";
  const over = cents(bill.amount_paid) - cents(bill.amount_to_pay);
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
                  <DropdownMenuItem
                    disabled={unsettle.isPending}
                    onClick={() => unsettle.mutate(undefined)}
                  >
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
          The payments come to {rand(over)} more than the bill.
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
                onClick={() => unlink.mutate(payment.id)}
              >
                <Unlink /> <span className="hidden sm:inline">Unlink</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-destructive">{error.message}</p>}

      {open === "link" && <LinkDialog bill={bill} onClose={() => setOpen(null)} />}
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

// Dialogs are portalled, but React still bubbles their submit to the bill's own form.
const contain = (e: SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

type Ticked = { payment: OfferedPayment; amount: string };

/** Ticks any number of outgoing payments, each with how much of it went to this bill. */
function LinkDialog({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [ticked, setTicked] = useState<Ticked[]>([]);
  const offered = useQuery({
    queryKey: ["bills", "offered", bill.id, q],
    queryFn: () =>
      api<OfferedPayment[]>(
        `/api/bills/${bill.id}/payments/${q ? `?${new URLSearchParams({ q }).toString()}` : ""}`,
      ),
  });
  const link = useBillChange(
    () =>
      linkPayments(
        bill.id,
        ticked.map(({ payment, amount }) => ({ transaction: payment.id, amount })),
      ),
    ticked.length === 1 ? "Payment linked" : "Payments linked",
  );
  const chosen = ticked.reduce((sum, row) => sum + cents(row.amount), 0);
  // Against the payments alone, so a bill marked settled by hand can still have them linked.
  const remaining = cents(bill.amount_to_pay) - cents(bill.amount_paid) - chosen;
  const isTicked = (id: number) => ticked.some((row) => row.payment.id === id);
  // Ticked payments stay in view when the search moves on.
  const rows = [
    ...ticked.map((row) => row.payment).filter((p) => !offered.data?.some((o) => o.id === p.id)),
    ...(offered.data ?? []),
  ];

  const toggle = (payment: OfferedPayment) =>
    setTicked((now) =>
      now.some((row) => row.payment.id === payment.id)
        ? now.filter((row) => row.payment.id !== payment.id)
        : [
            ...now,
            {
              payment,
              amount: (
                (remaining > 0 ? Math.min(remaining, cents(payment.left)) : cents(payment.left)) /
                100
              ).toFixed(2),
            },
          ],
    );
  const setAmount = (id: number, amount: string) =>
    setTicked((now) => now.map((row) => (row.payment.id === id ? { ...row, amount } : row)));

  const submit = (e: FormEvent) => {
    contain(e);
    link.mutate(undefined, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Link payments to this bill</DialogTitle>
          <DialogDescription>
            Tick every outgoing payment that went to the municipality for {formatMonth(bill.period)}
            . Search to find ones further from the due date.
          </DialogDescription>
        </DialogHeader>
        <form id="link-form" className="grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={submit}>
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
            <span className="font-medium tabular-nums">{rand(Math.abs(remaining))}</span>
          </p>
          {link.error && <p className="text-sm text-destructive">{link.error.message}</p>}
        </form>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="link-form" disabled={!ticked.length || link.isPending}>
            {link.isPending
              ? "Linking…"
              : ticked.length > 1
                ? `Link ${ticked.length} payments`
                : "Link payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SettleDialog({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const [date, setDate] = useState(bill.settled_on ?? today());
  const settle = useBillChange(
    () =>
      api<Bill>(`/api/bills/${bill.id}/settle/`, {
        method: "POST",
        body: JSON.stringify({ settled_on: date }),
      }),
    "Bill marked settled",
  );
  const submit = (e: FormEvent) => {
    contain(e);
    settle.mutate(undefined, { onSuccess: onClose });
  };
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark this bill settled</DialogTitle>
          <DialogDescription>
            For a bill paid outside the ledger, or one whose balance was carried onto the next bill.
            It then owes nothing, whatever its payments come to.
          </DialogDescription>
        </DialogHeader>
        <form id="settle-form" className="grid gap-4" onSubmit={submit}>
          <Field label="Settled on" htmlFor="settle-date">
            <Input
              id="settle-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          {settle.error && <p className="text-sm text-destructive">{settle.error.message}</p>}
        </form>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="settle-form" disabled={settle.isPending}>
            {settle.isPending ? "Saving…" : bill.settled_on ? "Save" : "Mark settled"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** On an outgoing payment: the municipal bills it went to, and a picker to link it to another. */
export function PaymentBills({ transaction }: { transaction: Transaction }) {
  const [picked, setPicked] = useState("");
  const linked = useQuery({
    queryKey: ["bills", "for-transaction", transaction.id],
    queryFn: () => api<BillSummary[]>(`/api/bills/?transaction=${transaction.id}`),
  });
  const owing = useQuery({
    queryKey: ["bills", "owing"],
    queryFn: () => api<BillSummary[]>("/api/bills/?status=unsettled"),
  });
  const link = useBillChange(
    () => linkPayments(Number(picked), [{ transaction: transaction.id }]),
    "Payment linked",
  );
  const unlink = useBillChange(
    ({ bill, payment }: { bill: number; payment: number }) => unlinkPayment(bill, payment),
    "Payment unlinked",
  );
  const parts = (linked.data ?? []).flatMap((bill) =>
    bill.payments
      .filter((payment) => payment.transaction === transaction.id)
      .map((payment) => ({ bill, payment })),
  );
  const left =
    cents(transaction.amount) - parts.reduce((sum, { payment }) => sum + cents(payment.amount), 0);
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
            onClick={() => link.mutate(undefined, { onSuccess: () => setPicked("") })}
          >
            <Link2 /> Link
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {parts.length > 0 && left > 0 ? `${rand(left)} of this payment isn't linked. ` : ""}
        Linking saves straight away.
      </p>
      {error && <p className="text-sm text-destructive">{error.message}</p>}
    </div>
  );
}
