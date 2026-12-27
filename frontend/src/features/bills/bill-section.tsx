import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { BillChargeType, TemplateSection } from "@/features/bill-templates/types";
import { formatCents } from "@/lib/money";

import { linesCents, type LineForm } from "./bill-form";
import { LineRow } from "./line-row";

const DEFAULT_ITEM = { label: "Add line", charge_type: "other" as BillChargeType };

/** One service on the bill: its lines, and a button for each item it usually has. */
export function BillSection({
  section,
  lines,
  onAdd,
  onChange,
  onRemove,
}: {
  section: TemplateSection;
  lines: LineForm[];
  onAdd: (label: string, type: BillChargeType) => void;
  onChange: (key: number, change: Partial<LineForm>) => void;
  onRemove: (key: number) => void;
}) {
  return (
    <section className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">
          {section.label}{" "}
          {lines.length > 0 && (
            <span className="ml-1 font-normal text-muted-foreground tabular-nums">
              {formatCents(linesCents(lines))}
            </span>
          )}
        </h3>
        <div className="flex flex-wrap gap-1">
          {(section.items.length ? section.items : [DEFAULT_ITEM]).map((item) => (
            <Button
              key={item.label}
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onAdd(item.label === DEFAULT_ITEM.label ? "" : item.label, item.charge_type)
              }
            >
              <Plus /> {item.label}
            </Button>
          ))}
        </div>
      </div>
      {lines.map((line) => (
        <LineRow
          key={line.key}
          section={section}
          line={line}
          onChange={(change) => onChange(line.key, change)}
          onRemove={() => onRemove(line.key)}
        />
      ))}
    </section>
  );
}
