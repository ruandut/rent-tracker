import { RecordDialog, useCrudDialog } from "@/components/crud-dialog";
import { CheckField, LabelOptions, SelectField, TextField } from "@/components/form";
import { today } from "@/lib/format";

import { useRemoveSummary, useSaveSummary } from "./api";
import {
  SUMMARY_FREQUENCIES,
  type SummaryChannel,
  type SummaryForm,
  type SummaryFrequency,
  type SummarySchedule,
} from "./types";

const toForm = (row?: SummarySchedule): SummaryForm => ({
  name: row?.name ?? "",
  channel: row?.channel ?? "email",
  recipient: row?.recipient ?? "",
  frequency: row?.frequency ?? "monthly",
  // The API returns local time with an offset; a datetime-local input wants it without.
  start_at: row ? row.start_at.slice(0, 16) : `${today()}T08:00`,
  is_enabled: row?.is_enabled ?? true,
});

export const useSummaryDialog = () => useCrudDialog<SummarySchedule, SummaryForm>(toForm);

export function SummaryDialog({ dialog }: { dialog: ReturnType<typeof useSummaryDialog> }) {
  const { form, set, editing } = dialog;
  const isEmail = form.channel === "email";
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveSummary()}
      remove={useRemoveSummary()}
      toBody={(form) => form}
      title={editing ? "Edit summary" : "Add summary"}
      deleteLabel={editing?.name}
    >
      <TextField
        id="s-name"
        label="Name"
        required
        placeholder="Month-end summary"
        value={form.name}
        onChange={(value) => set("name", value)}
      />
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <SelectField
          id="s-channel"
          label="Send by"
          value={form.channel}
          onChange={(value) => set("channel", value as SummaryChannel)}
        >
          <option value="email">Email</option>
          <option value="telegram">Telegram</option>
        </SelectField>
        <TextField
          id="s-recipient"
          label={isEmail ? "Email address" : "Telegram chat ID"}
          hint={isEmail ? undefined : "Bots can't message phone numbers. See the steps below."}
          required
          type={isEmail ? "email" : "text"}
          placeholder={isEmail ? "you@example.com" : "123456789"}
          value={form.recipient}
          onChange={(value) => set("recipient", value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          id="s-start"
          label="First send"
          type="datetime-local"
          required
          value={form.start_at}
          onChange={(value) => set("start_at", value)}
        />
        <SelectField
          id="s-frequency"
          label="Repeats"
          value={form.frequency}
          onChange={(value) => set("frequency", value as SummaryFrequency)}
        >
          <LabelOptions labels={SUMMARY_FREQUENCIES} />
        </SelectField>
      </div>
      <CheckField
        label="On"
        checked={form.is_enabled}
        onChange={(value) => set("is_enabled", value)}
      />
    </RecordDialog>
  );
}
