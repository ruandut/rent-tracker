import { Banknote, CreditCard, Landmark, PiggyBank, Plus, Wallet } from "lucide-react";

import { FilterBar } from "@/components/filter-bar";
import { EmptyState, ListState, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import { usePaymentMethods } from "./api";
import { PaymentMethodDialog, usePaymentMethodDialog } from "./payment-method-dialog";
import { PAYMENT_METHOD_KINDS, type PaymentMethodKind } from "./types";

const ICONS: Record<PaymentMethodKind, typeof Wallet> = {
  bank_account: Landmark,
  savings_account: PiggyBank,
  credit_card: CreditCard,
  debit_card: CreditCard,
  cash: Banknote,
  other: Wallet,
};

export function PaymentMethodsPage() {
  const query = usePaymentMethods();
  const rows = query.data;
  const dialog = usePaymentMethodDialog();

  return (
    <Page
      filters={<FilterBar />}
      description="The cards and accounts money moves through. Balance is all-time; in, out and moved follow the filters."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add payment method
        </Button>
      }
    >
      <ListState
        query={query}
        rows={rows}
        skeletonRows={3}
        empty={
          <EmptyState title="No payment methods yet">
            Add the bank account your rent goes into.
          </EmptyState>
        }
      >
        {(rows) => (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((row) => {
              const Icon = ICONS[row.kind];
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => dialog.openEdit(row)}
                  className={cn(
                    "grid gap-4 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/50",
                    !row.is_active && "opacity-60",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-muted">
                      <Icon className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {PAYMENT_METHOD_KINDS[row.kind]}
                        {row.institution && ` · ${row.institution}`}
                        {row.last4 && ` · ••${row.last4}`}
                      </div>
                    </div>
                    {!row.is_active && <Badge variant="outline">Inactive</Badge>}
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Balance</div>
                    <div className="text-xl font-semibold tabular-nums">
                      {formatMoney(row.balance)}
                    </div>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      In {formatMoney(row.income)}
                    </span>
                    <span className="text-rose-600 dark:text-rose-400">
                      Out {formatMoney(row.expense)}
                    </span>
                  </div>
                  {(row.moved_in > 0 || row.moved_out > 0) && (
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>Moved in {formatMoney(row.moved_in)}</span>
                      <span>Moved out {formatMoney(row.moved_out)}</span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </ListState>

      <PaymentMethodDialog dialog={dialog} />
    </Page>
  );
}
