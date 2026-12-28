import { useState } from "react";

import { TextField } from "@/components/form";
import { FormDialog } from "@/components/form-dialog";
import { today } from "@/lib/format";

import { useSettleBill } from "./api";
import type { Bill } from "./types";

export function SettleDialog({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const [date, setDate] = useState(bill.settled_on ?? today());
  const settle = useSettleBill(bill.id);
  return (
    <FormDialog
      onOpenChange={(open) => !open && onClose()}
      title="Mark this bill settled"
      description="For a bill paid outside the ledger, or one whose balance was carried onto the next bill. It then owes nothing, whatever its payments come to."
      submit={settle.isPending ? "Saving…" : bill.settled_on ? "Save" : "Mark settled"}
      pending={settle.isPending}
      error={settle.error?.message}
      onSubmit={() => settle.mutate(date, { onSuccess: onClose })}
    >
      <TextField
        id="settle-date"
        label="Settled on"
        type="date"
        required
        value={date}
        onChange={setDate}
      />
    </FormDialog>
  );
}
