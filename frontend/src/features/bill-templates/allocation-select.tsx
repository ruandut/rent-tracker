import { NativeSelect } from "@/components/form";
import { useAllUnits } from "@/features/units/api";

import type { Allocation } from "./types";

const allocationValue = (allocation: Allocation | null) => {
  if (!allocation) return "";
  return allocation.to === "unit" ? `unit:${allocation.rental_unit}` : allocation.to;
};

const toAllocation = (value: string): Allocation | null => {
  if (value === "") return null;
  if (value.startsWith("unit:")) return { to: "unit", rental_unit: Number(value.slice(5)) };
  return { to: value as "split" | "owner" };
};

/** Who a bill PDF's lines are charged to: split between the units, one unit, or the owner. */
export function AllocationSelect({
  value,
  inherit,
  onChange,
}: {
  value: Allocation | null;
  /** Offers "Same as service", for an item. */
  inherit?: boolean;
  onChange: (allocation: Allocation | null) => void;
}) {
  const units = useAllUnits().data ?? [];
  const unitId = value?.to === "unit" ? value.rental_unit : null;
  const shown = units.filter((unit) => unit.is_active || unit.id === unitId);
  const missing = unitId !== null && !units.some((unit) => unit.id === unitId);
  return (
    <NativeSelect
      aria-label={inherit ? "Item charged to" : "Charged to"}
      className="w-auto"
      value={allocationValue(value)}
      onChange={(e) => onChange(toAllocation(e.target.value))}
    >
      {inherit && <option value="">Same as service</option>}
      <option value="split">Split between units</option>
      <option value="owner">Owner</option>
      <optgroup label="One unit">
        {shown.map((unit) => (
          <option key={unit.id} value={`unit:${unit.id}`}>
            {unit.name}
          </option>
        ))}
        {missing && <option value={`unit:${unitId}`}>A deleted unit (choose another)</option>}
      </optgroup>
    </NativeSelect>
  );
}
