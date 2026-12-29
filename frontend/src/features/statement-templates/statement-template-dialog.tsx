import { RecordDialog, type CrudDialogState } from "@/components/crud-dialog";
import { CheckField, LabelOptions, SelectField, TextAreaField, TextField } from "@/components/form";

import { useRemoveStatementTemplate, useSaveStatementTemplate } from "./api";
import { DATE_FORMATS, toBody } from "./definition";
import type { StatementTemplate, StatementTemplateForm } from "./types";

const LABELS = [
  { key: "opening_label", label: "Opening balance label", bank: "STATEMENT OPENING BALANCE" },
  { key: "account_label", label: "Account number label", bank: "Account number:" },
  { key: "from_label", label: "Start date label (optional)", bank: "From:" },
  { key: "to_label", label: "End date label (optional)", bank: "To:" },
  { key: "payments_label", label: "Money out total label (optional)", bank: "Payments" },
  { key: "deposits_label", label: "Money in total label (optional)", bank: "Deposits" },
] as const;

export function StatementTemplateDialog({
  dialog,
}: {
  dialog: CrudDialogState<StatementTemplate, StatementTemplateForm>;
}) {
  const { form, set, editing } = dialog;
  return (
    <RecordDialog
      dialog={dialog}
      save={useSaveStatementTemplate()}
      remove={useRemoveStatementTemplate()}
      toBody={toBody}
      title={editing ? "Edit statement template" : "New statement template"}
      description="How one bank lays out its statement. Upload a statement to try it: nothing is saved until you import."
      canDelete={(row) => !row.is_default}
      deleteLabel="this template"
    >
      <TextField
        id="st-name"
        label="Name"
        required
        value={form.name}
        onChange={(value) => set("name", value)}
      />
      <CheckField
        label="Default: tried first when more than one template fits"
        checked={form.is_default}
        disabled={editing?.is_default}
        onChange={(checked) => set("is_default", checked)}
      />
      <TextAreaField
        id="st-recognise"
        label="Texts that identify this bank, one per line"
        hint="Standard Bank: standardbank.co.za and STATEMENT OPENING BALANCE"
        required
        value={form.recognise}
        onChange={(value) => set("recognise", value)}
      />
      <SelectField
        id="st-date-format"
        label="Date format"
        hint="Standard Bank: DD MMM YY"
        value={form.date_format}
        onChange={(value) => set("date_format", value)}
      >
        <LabelOptions labels={Object.fromEntries(DATE_FORMATS.map((f) => [f, f]))} />
      </SelectField>
      <div className="grid gap-3 sm:grid-cols-2">
        {LABELS.map(({ key, label, bank }) => (
          <TextField
            key={key}
            id={`st-${key}`}
            label={label}
            hint={`Standard Bank: ${bank}`}
            required={key === "opening_label" || key === "account_label"}
            value={form[key]}
            onChange={(value) => set(key, value)}
          />
        ))}
      </div>
      <TextAreaField
        id="st-transfer-words"
        label="Words that mean a transfer, one per line (optional)"
        hint="Standard Bank: IB TRANSFER TO and IB TRANSFER FROM"
        value={form.transfer_words}
        onChange={(value) => set("transfer_words", value)}
      />
    </RecordDialog>
  );
}
