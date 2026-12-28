import { X } from "lucide-react";

import { LabelOptions, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BILL_CHARGE_TYPES,
  type BillChargeType,
  type TemplateSection,
} from "@/features/bill-templates/types";
import { formatDate } from "@/lib/format";
import { formatCents } from "@/lib/money";

import { fieldApplies, linesCents, type LineForm, usageRead } from "./bill-form";
import { AmountInput, FieldInput } from "./field-input";

/** One line of the bill: what it's for, what it cost, and its section's own fields. */
export function LineRow({
  section,
  line,
  onChange,
  onRemove,
}: {
  section: TemplateSection;
  line: LineForm;
  onChange: (change: Partial<LineForm>) => void;
  onRemove: () => void;
}) {
  const vat = section.fields.find((field) => field.key === "vat");
  const others = section.fields.filter((field) => field.key !== "vat" && fieldApplies(field, line));
  const setValue = (key: string, value: string) =>
    onChange({ values: { ...line.values, [key]: value } });

  const fillUsage = () => {
    if (line.values.usage || !others.some((field) => field.key === "usage")) return;
    const used = usageRead(line.values);
    if (used !== null) setValue("usage", used);
  };

  return (
    <div className="grid gap-2 border-t pt-3 first-of-type:border-t-0 first-of-type:pt-0">
      {line.charged_on && (
        <p className="text-xs text-muted-foreground">Dated {formatDate(line.charged_on)}</p>
      )}
      <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Input
          aria-label="Description"
          placeholder="As printed on the bill"
          value={line.description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
        <NativeSelect
          aria-label="Type of charge"
          value={line.charge_type}
          onChange={(e) => onChange({ charge_type: e.target.value as BillChargeType })}
        >
          <LabelOptions labels={BILL_CHARGE_TYPES} />
        </NativeSelect>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <AmountInput
          aria-label="Charge excluding VAT"
          placeholder={vat ? "Excl. VAT" : "Amount"}
          required
          value={line.amount_excl}
          onChange={(amount_excl) => onChange({ amount_excl })}
        />
        {vat ? (
          <FieldInput
            field={vat}
            placeholder={vat.label}
            value={line.values.vat ?? ""}
            onChange={(value) => setValue("vat", value)}
          />
        ) : (
          <span />
        )}
        <span
          className="col-start-1 row-start-2 text-sm text-muted-foreground tabular-nums sm:col-start-auto sm:row-start-auto sm:text-right"
          title="Line total"
        >
          {formatCents(linesCents([line]))}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Remove line"
          onClick={onRemove}
        >
          <X />
        </Button>
      </div>
      {others.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {others.map((field) => {
            const label =
              field.key === "usage" && section.usage_unit
                ? `${field.label} (${section.usage_unit})`
                : field.label;
            return (
              <FieldInput
                key={field.key}
                field={field}
                label={label}
                placeholder={label}
                value={line.values[field.key] ?? ""}
                onChange={(value) => setValue(field.key, value)}
                onBlur={fillUsage}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
