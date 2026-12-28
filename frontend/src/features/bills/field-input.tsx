import { Input } from "@/components/ui/input";
import type { TemplateField } from "@/features/bill-templates/types";

import { parseBillAmount } from "./amounts";

/** Takes amounts the way the bill prints them, so they can be pasted straight across. */
export function AmountInput({
  value,
  onChange,
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  id?: string;
  "aria-label"?: string;
  placeholder?: string;
}) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      className="text-right tabular-nums"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => onChange(parseBillAmount(value))}
    />
  );
}

/** One template field, as the input its type calls for. */
export function FieldInput({
  field,
  label = field.label,
  value,
  onChange,
  onBlur,
  id,
  placeholder,
}: {
  field: TemplateField;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  id?: string;
  placeholder?: string;
}) {
  const common = { id, required: field.required, placeholder, value };
  if (field.type === "money") {
    return <AmountInput {...common} aria-label={label} onChange={onChange} />;
  }
  return (
    <Input
      {...common}
      aria-label={label}
      title={label}
      type={field.type === "date" ? "date" : "text"}
      inputMode={field.type === "number" ? "decimal" : undefined}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
    />
  );
}
