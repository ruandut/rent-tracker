import { Link } from "@tanstack/react-router";
import { ArrowRightLeft, FileUp, Minus, Plus } from "lucide-react";

import { EmptyState, ListState, Page, Stat } from "@/components/page";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/features/filters";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { formatCount } from "@/lib/format";
import { formatCents, sumCents } from "@/lib/money";
import { useFilters } from "@/stores/filters";

import { useTransactions } from "./api";
import { TransactionDialog, useTransactionDialog } from "./transaction-dialog";
import { TransactionFilters, useTransactionFilters } from "./transaction-filters";
import { startingAccounts } from "./transaction-form";
import { TransactionTable } from "./transaction-table";
import type { TransactionKind } from "./types";

export function TransactionsPage() {
  const { params, ...filters } = useTransactionFilters();
  const query = useTransactions(params);
  const rows = query.data;
  const methods = useAllPaymentMethods();
  const unit = useFilters((s) => s.unit);

  const dialog = useTransactionDialog();
  const openNew = (kind: TransactionKind) =>
    dialog.openNew({ kind, rental_unit: unit, ...startingAccounts(kind, methods.data) });

  const total = (kind: TransactionKind) =>
    sumCents(
      rows?.filter((row) => row.kind === kind),
      (row) => row.amount,
    );
  const income = total("income");
  const expense = total("expense");

  return (
    <Page
      filters={<FilterBar />}
      description="Every rand in and out of the rental accounts, and moved between them."
      actions={
        <>
          <Button variant="outline" asChild>
            <Link to="/transactions/import">
              <FileUp /> Import statement
            </Link>
          </Button>
          <Button variant="outline" onClick={() => openNew("transfer")}>
            <ArrowRightLeft /> Log transfer
          </Button>
          <Button variant="outline" onClick={() => openNew("income")}>
            <Plus /> Log income
          </Button>
          <Button onClick={() => openNew("expense")}>
            <Minus /> Log expense
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="In" value={formatCents(income)} tone="in" />
        <Stat label="Out" value={formatCents(expense)} tone="out" />
        <Stat
          label="Net"
          value={formatCents(income - expense)}
          hint={formatCount(rows?.length ?? 0, "transaction")}
        />
      </div>

      <TransactionFilters {...filters} />

      <ListState
        query={query}
        rows={rows}
        empty={
          <EmptyState title="No transactions match">Try a wider date range, or log one.</EmptyState>
        }
      >
        {(rows) => <TransactionTable rows={rows} onSelect={dialog.openEdit} />}
      </ListState>

      <TransactionDialog dialog={dialog} />
    </Page>
  );
}
