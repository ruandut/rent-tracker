import { useAll, useList, useRemove, useSave } from "@/lib/queries";
import { useFilters } from "@/stores/filters";

import type { RentalUnit, UnitForm } from "./types";

const UNITS = "units";

/** Those in the filters' range, with their totals for it. */
export const useUnits = () => useList<RentalUnit>(UNITS);

export const useAllUnits = () => useAll<RentalUnit>(UNITS);

export const useSaveUnit = () => useSave<UnitForm>(UNITS, "Rental unit");
export const useRemoveUnit = () => useRemove(UNITS, "Rental unit");

/** The unit a new record starts on: the one filtered to, else the first. */
export function useStartingUnit() {
  const filtered = useFilters((state) => state.unit);
  const units = useAllUnits();
  return filtered || String(units.data?.[0]?.id ?? "");
}
