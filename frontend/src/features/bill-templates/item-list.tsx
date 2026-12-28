import { Plus } from "lucide-react";

import { LabelOptions, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { AllocationSelect } from "./allocation-select";
import { moved, newItem, replaced, without } from "./definition";
import { RowButtons } from "./row-buttons";
import { BILL_CHARGE_TYPES, type BillChargeType, type TemplateItem } from "./types";

/** The one-click items offered when logging a bill in this service. */
export function ItemList({
  items,
  onChange,
}: {
  items: TemplateItem[];
  onChange: (items: TemplateItem[]) => void;
}) {
  return (
    <div className="grid gap-2">
      {items.map((item, index) => {
        const change = (update: Partial<TemplateItem>) =>
          onChange(replaced(items, index, { ...item, ...update }));
        return (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Item label"
              className="min-w-40 flex-1"
              required
              value={item.label}
              onChange={(e) => change({ label: e.target.value })}
            />
            <NativeSelect
              aria-label="Item charge type"
              className="w-auto"
              value={item.charge_type}
              onChange={(e) => change({ charge_type: e.target.value as BillChargeType })}
            >
              <LabelOptions labels={BILL_CHARGE_TYPES} />
            </NativeSelect>
            <AllocationSelect
              inherit
              value={item.allocation ?? null}

              onChange={(allocation) => change({ allocation })}
            />
            <RowButtons
              name="item"
              onMove={(by) => onChange(moved(items, index, by))}
              onRemove={() => onChange(without(items, index))}
            />
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => onChange([...items, newItem()])}
      >
        <Plus /> Add item
      </Button>
    </div>
  );
}
