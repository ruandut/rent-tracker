import { useState } from "react";

import type { BillChargeType } from "@/features/bill-templates/types";
import { useAllUnits } from "@/features/units/api";
import { useForm } from "@/lib/use-form";

import {
  applyDraft,
  type BillForm,
  type LineForm,
  newTab,
  OWNER,
  type UnitForm,
  withLine,
} from "./bill-form";
import type { BillLayout, BillPdfDraft } from "./types";

/** The bill being typed in, one tab per rental unit and the owner, and which tab is open. */
export function useBillForm(initial: BillForm, layout: BillLayout) {
  const { form, set, setForm } = useForm(() => initial);
  const [activeKey, setActiveKey] = useState(initial.units[0].key);
  const units = useAllUnits();
  const active = form.units.find((unit) => unit.key === activeKey) ?? form.units[0];

  const nameOf = (unit: UnitForm) =>
    unit.rental_unit === OWNER
      ? "Owner"
      : (units.data?.find((other) => String(other.id) === unit.rental_unit)?.name ?? "New unit");

  const inUse = units.data?.filter((unit) => unit.is_active) ?? [];
  const isOnBill = (rental_unit: string) =>
    form.units.some((unit) => unit.rental_unit === rental_unit);
  // What a new tab could be: a unit not on the bill yet, or the owner.
  const free = [...inUse.map((unit) => String(unit.id)), OWNER].filter((id) => !isOnBill(id));

  const changeActive = (change: (unit: UnitForm) => UnitForm) =>
    setForm((now) => ({
      ...now,
      units: now.units.map((unit) => (unit.key === active.key ? change(unit) : unit)),
    }));

  return {
    form,
    set,
    setValue: (key: string, value: string) =>
      setForm((now) => ({ ...now, values: { ...now.values, [key]: value } })),

    active,
    open: (unit: UnitForm) => setActiveKey(unit.key),
    nameOf,

    canAddUnit: free.length > form.units.filter((unit) => !unit.rental_unit).length,
    /** Adds a tab, or a copy of the open one. With one unit left, that's the one it's for. */
    addUnit: (copy: boolean) => {
      const tab = newTab(free.length === 1 ? free[0] : "", copy ? active.lines : []);
      set("units", [...form.units, tab]);
      setActiveKey(tab.key);
    },
    removeUnit: () => {
      const rest = form.units.filter((unit) => unit.key !== active.key);
      set("units", rest);
      setActiveKey(rest[0].key);
    },
    chargeTo: (rental_unit: string) => changeActive((unit) => ({ ...unit, rental_unit })),

    addLine: (section: string, description: string, type: BillChargeType) =>
      changeActive((unit) => withLine(unit, layout, section, description, type)),
    changeLine: (key: number, change: Partial<LineForm>) =>
      changeActive((unit) => ({
        ...unit,
        lines: unit.lines.map((line) => (line.key === key ? { ...line, ...change } : line)),
      })),
    removeLine: (key: number) =>
      changeActive((unit) => ({ ...unit, lines: unit.lines.filter((line) => line.key !== key) })),

    /** Fills it in from a PDF. */
    fill: (found: BillPdfDraft) => {
      const onlyUnit = inUse.length === 1 ? String(inUse[0].id) : "";
      const next = applyDraft(form, found, layout, active.key, onlyUnit);
      setForm(next);
      if (!next.units.some((unit) => unit.key === active.key)) setActiveKey(next.units[0].key);
    },
  };
}

export type BillFormState = ReturnType<typeof useBillForm>;
