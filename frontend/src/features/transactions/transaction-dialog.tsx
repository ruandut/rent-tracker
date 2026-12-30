import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { PaymentBills } from "@/features/bills";

import { useRemoveTransaction, useSaveTransaction } from "./api";
import { TransactionFields } from "./transaction-fields";
import { toBody, toForm } from "./transaction-form";
import type { Transaction, TransactionForm, TransactionKind } from "./types";

const LOG_TITLES: Record<TransactionKind, string> = {
  income: "Log income",
  expense: "Log expense",
  transfer: "Log transfer",
};

export const useTransactionDialog = () => useCrudDialog<Transaction, TransactionForm>(toForm);

export function TransactionDialog({ dialog }: { dialog: ReturnType<typeof useTransactionDialog> }) {
  const { form, set, editing } = dialog;

  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveTransaction()}
      remove={useRemoveTransaction()}
      toBody={toBody}
      title={editing ? "Edit transaction" : LOG_TITLES[form.kind]}
      deleteLabel="this transaction"
    >
      <TransactionFields form={form} set={set}>
        {editing?.kind === "expense" && form.kind === "expense" && (
          <PaymentBills key={editing.id} transaction={editing} />
        )}
      </TransactionFields>
    </RecordDialog>
  );
}
