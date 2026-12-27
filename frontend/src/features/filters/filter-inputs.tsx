import type { ComponentProps } from "react";
import { useShallow } from "zustand/react/shallow";

import { LabelOptions, NativeSelect, RecordOptions } from "@/components/form";
import { Input } from "@/components/ui/input";
import { useAllUnits } from "@/features/units/api";
import { type Preset, PRESETS, rangeFor, useFilters } from "@/stores/filters";

export function useFilterState() {
  const filters = useFilters(useShallow((s) => s));
  return { filters, ...rangeFor(filters) };
}

export function PresetSelect(props: Pick<ComponentProps<"select">, "id" | "className">) {
  const { filters } = useFilterState();
  return (
    <NativeSelect
      aria-label="Date range"
      value={filters.preset}
      onChange={(e) => filters.setPreset(e.target.value as Preset)}
      {...props}
    >
      <LabelOptions labels={PRESETS} />
    </NativeSelect>
  );
}

export function UnitSelect(props: Pick<ComponentProps<"select">, "id" | "className">) {
  const { filters } = useFilterState();
  const units = useAllUnits();
  return (
    <NativeSelect
      aria-label="Rental unit"
      value={filters.unit}
      onChange={(e) => filters.setUnit(e.target.value)}
      {...props}
    >
      <option value="">All units</option>
      <RecordOptions rows={units.data} />
    </NativeSelect>
  );
}

export function FromInput(props: Pick<ComponentProps<"input">, "id" | "className">) {
  const { filters, from, to } = useFilterState();
  return (
    <Input
      type="date"
      aria-label="From"
      value={from}
      max={to || undefined}
      onChange={(e) => filters.setRange(e.target.value, to)}
      {...props}
    />
  );
}

export function ToInput(props: Pick<ComponentProps<"input">, "id" | "className">) {
  const { filters, from, to } = useFilterState();
  return (
    <Input
      type="date"
      aria-label="To"
      value={to}
      min={from || undefined}
      onChange={(e) => filters.setRange(from, e.target.value)}
      {...props}
    />
  );
}
