import { Plus, X } from "lucide-react";

import { NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCents, lineCents } from "@/lib/money";

import type { CustomLine } from "./types";

export const blankLine = (): CustomLine => ({
  description: "",
  quantity: "1",
  unit_price: "",
  vat_rate: "0",
});

/** The lines of an invoice made by hand, and what they come to. */
export function CustomLines({
  lines,
  onChange,
}: {
  lines: CustomLine[];
  onChange: (lines: CustomLine[]) => void;
}) {
  const change = (index: number, key: keyof CustomLine, value: string) =>
    onChange(lines.map((line, i) => (i === index ? { ...line, [key]: value } : line)));
  const total = lines.reduce(
    (sum, line) => sum + lineCents(line.quantity, line.unit_price, line.vat_rate),
    0,
  );
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">Lines</span>
      {lines.map((line, index) => (
        <div
          key={index}
          className="grid grid-cols-[3.5rem_minmax(0,1fr)_6.5rem_auto] items-center gap-2 border-b pb-2 sm:grid-cols-[minmax(0,1fr)_3.5rem_5.5rem_6.5rem_auto] sm:border-0 sm:pb-0"
        >
          <Input
            aria-label={`Line ${index + 1} description`}
            placeholder="Description"
            required
            className="col-span-4 sm:col-span-1"
            value={line.description}
            onChange={(e) => change(index, "description", e.target.value)}
          />
          <Input
            aria-label={`Line ${index + 1} quantity`}
            type="number"
            inputMode="decimal"
            min="0.001"
            step="any"
            required
            value={line.quantity}
            onChange={(e) => change(index, "quantity", e.target.value)}
          />
          <Input
            aria-label={`Line ${index + 1} unit price`}
            placeholder="Price"
            type="number"
            inputMode="decimal"
            step="0.01"
            required
            value={line.unit_price}
            onChange={(e) => change(index, "unit_price", e.target.value)}
          />
          <NativeSelect
            aria-label={`Line ${index + 1} VAT`}
            value={line.vat_rate}
            onChange={(e) => change(index, "vat_rate", e.target.value)}
          >
            <option value="0">No VAT</option>
            <option value="15">15% VAT</option>
          </NativeSelect>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove line ${index + 1}`}
            disabled={lines.length === 1}
            onClick={() => onChange(lines.filter((_, i) => i !== index))}
          >
            <X />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...lines, blankLine()])}
        >
          <Plus /> Add line
        </Button>
        <span className="text-sm font-medium tabular-nums">Total {formatCents(total)}</span>
      </div>
    </div>
  );
}
