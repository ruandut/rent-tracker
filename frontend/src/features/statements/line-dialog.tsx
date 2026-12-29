import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { TransactionFields } from "@/features/transactions";
import type { TransactionForm } from "@/features/transactions/types";
import { useForm } from "@/lib/use-form";

import type { ReviewRow } from "./types";

/** Edits one line of the review. Nothing reaches the ledger until the import. */
export function LineDialog({
  row,
  account,
  onChange,
  onClose,
}: {
  row: ReviewRow;
  /** The statement's account, which the line stays on. */
  account: number;
  onChange: (change: Partial<ReviewRow>) => void;
  onClose: () => void;
}) {
  const { form, set } = useForm<TransactionForm>(() => row.form);
  const done = (change: Partial<ReviewRow> = {}) => {
    onChange({ form, ...change });
    onClose();
  };

  return (
    <FormDialog
      onOpenChange={onClose}
      className="sm:max-w-lg"
      title="Edit line"
      description={<span className="break-words whitespace-pre-line">{row.bank_text}</span>}
      submit="Done"
      pending={false}
      onSubmit={() => done()}
      footer={
        <Button type="button" variant="outline" onClick={() => done({ kept: !row.kept })}>
          {row.kept ? "Remove" : "Put back"}
        </Button>
      }
    >
      <TransactionFields
        form={form}
        set={set}
        fixed={{ account: String(account), direction: row.amount > 0 ? "income" : "expense" }}
      />
    </FormDialog>
  );
}
