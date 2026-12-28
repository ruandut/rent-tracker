import { Copy, Plus } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ChooseOption, SelectField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAllUnits } from "@/features/units/api";
import { formatCount } from "@/lib/format";
import { formatCents } from "@/lib/money";

import { linesCents, OWNER } from "./bill-form";
import type { BillFormState } from "./use-bill-form";

/** The bill's tabs, and who the open one is charged to. */
export function UnitTabs({ state }: { state: BillFormState }) {
  const { form, active, open, nameOf, canAddUnit, addUnit, removeUnit, chargeTo } = state;
  const [removing, setRemoving] = useState(false);
  const units = useAllUnits();
  const isElsewhere = (rental_unit: string) =>
    form.units.some((unit) => unit.key !== active.key && unit.rental_unit === rental_unit);

  return (
    <section className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          value={String(active.key)}
          onValueChange={(key) => {
            const tab = form.units.find((unit) => String(unit.key) === key);
            if (tab) open(tab);
          }}
          className="min-w-0"
        >
          <TabsList className="h-auto flex-wrap justify-start">
            {form.units.map((unit) => (
              <TabsTrigger key={unit.key} value={String(unit.key)}>
                {nameOf(unit)}
                <span className="text-muted-foreground tabular-nums">
                  {formatCents(linesCents(unit.lines))}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canAddUnit}
            title={canAddUnit ? undefined : "Every rental unit is already on this bill"}
            onClick={() => addUnit(false)}
          >
            <Plus /> Add unit
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canAddUnit}
            title={
              canAddUnit
                ? "Start another unit from a copy of this one"
                : "Every rental unit is already on this bill"
            }
            onClick={() => addUnit(true)}
          >
            <Copy /> Copy to another unit
          </Button>
        </div>
      </div>
      <div className="flex items-end gap-2">
        <SelectField
          id="b-unit"
          label="Charged to"
          fieldClassName="max-w-xs flex-1"
          required
          value={active.rental_unit}
          onChange={chargeTo}
        >
          <ChooseOption />
          {units.data
            ?.filter((unit) => unit.is_active || String(unit.id) === active.rental_unit)
            .map((unit) => (
              <option key={unit.id} value={unit.id} disabled={isElsewhere(String(unit.id))}>
                {unit.name}
              </option>
            ))}
          <option value={OWNER} disabled={isElsewhere(OWNER)}>
            Owner
          </option>
        </SelectField>
        {form.units.length > 1 && (
          <Button type="button" variant="ghost" onClick={() => setRemoving(true)}>
            Remove from bill
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`Remove ${nameOf(active)} from this bill?`}
        action="Remove"
        onConfirm={removeUnit}
      >
        Its {formatCount(active.lines.length, "line")} {active.lines.length === 1 ? "goes" : "go"}{" "}
        too. Nothing changes until you save the bill.
      </ConfirmDialog>
    </section>
  );
}
