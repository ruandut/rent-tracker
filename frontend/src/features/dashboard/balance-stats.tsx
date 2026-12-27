import { ArrowDownLeft, ArrowUpRight, PiggyBank, Wallet } from "lucide-react";

import { Stat } from "@/components/page";
import { formatMoney, formatMonth } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { Dashboard } from "./types";

/** The accounts' balances now, savings apart, and what moved this month. */
export function BalanceStats({ data }: { data: Dashboard }) {
  const monthName = formatMonth(data.month.start);
  const savingsAccounts = data.accounts.filter((a) => a.kind === "savings_account");
  const everydayAccounts = data.accounts.filter((a) => a.kind !== "savings_account");
  const listBalances = (accounts: Dashboard["accounts"]) =>
    accounts.map((a) => `${a.name}: ${formatMoney(a.balance)}`).join(" · ");
  return (
    <div
      className={cn(
        "grid gap-4",
        savingsAccounts.length > 0 ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-3",
      )}
    >
      <Stat
        label={savingsAccounts.length > 0 ? "Available" : "Account balance"}
        value={formatMoney(data.available)}
        icon={<Wallet className="size-4" />}
        hint={
          everydayAccounts.length > 1
            ? listBalances(everydayAccounts)
            : "All active payment methods"
        }
      />
      {savingsAccounts.length > 0 && (
        <Stat
          label="Savings"
          value={formatMoney(data.savings)}
          icon={<PiggyBank className="size-4" />}
          hint={
            savingsAccounts.length > 1
              ? listBalances(savingsAccounts)
              : `${formatMoney(data.balance)} across all accounts`
          }
        />
      )}
      <Stat
        label={`In · ${monthName}`}
        value={formatMoney(data.month.income)}
        tone="in"
        icon={<ArrowDownLeft className="size-4" />}
        hint="Money received this month"
      />
      <Stat
        label={`Out · ${monthName}`}
        value={formatMoney(data.month.expense)}
        tone="out"
        icon={<ArrowUpRight className="size-4" />}
        hint={`Net ${formatMoney(data.month.net)} this month`}
      />
    </div>
  );
}
