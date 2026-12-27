import { CalendarRange } from "lucide-react";
import { useState } from "react";

import { Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAllUnits } from "@/features/units/api";
import { formatDate } from "@/lib/format";
import { PRESETS } from "@/stores/filters";

import { FromInput, PresetSelect, ToInput, UnitSelect, useFilterState } from "./filter-inputs";

/** On a phone: one button naming the filters set, which opens them in a dialog. */
export function MobileFilter() {
  const [open, setOpen] = useState(false);
  const { filters, from, to } = useFilterState();
  const units = useAllUnits();

  const period =
    filters.preset === "custom" && from && to
      ? `${formatDate(from)} – ${formatDate(to)}`
      : PRESETS[filters.preset];
  const unit = units.data?.find((u) => String(u.id) === filters.unit)?.name ?? "All units";

  return (
    <>
      <Button
        variant="outline"
        className="w-full justify-start"
        aria-label={`Filters: ${period}, ${unit}`}
        onClick={() => setOpen(true)}
      >
        <CalendarRange />
        <span className="min-w-0 truncate">
          {period} · {unit}
        </span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Filters</DialogTitle>
            <DialogDescription>These apply to every screen with filters.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field label="Date range" htmlFor="filter-preset">
              <PresetSelect id="filter-preset" />
            </Field>
            {filters.preset !== "all" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="From" htmlFor="filter-from">
                  <FromInput id="filter-from" className="min-w-0" />
                </Field>
                <Field label="To" htmlFor="filter-to">
                  <ToInput id="filter-to" className="min-w-0" />
                </Field>
              </div>
            )}
            <Field label="Rental unit" htmlFor="filter-unit">
              <UnitSelect id="filter-unit" />
            </Field>
          </div>
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
