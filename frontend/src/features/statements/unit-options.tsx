import { RecordOptions } from "@/components/form";
import { useAllUnits } from "@/features/units/api";

/** The units still in use, and the one already chosen. */
export function UnitOptions({ chosen }: { chosen?: string }) {
  const units = useAllUnits();
  return (
    <>
      <option value="">General / not unit-specific</option>
      <RecordOptions
        rows={units.data?.filter((unit) => unit.is_active || String(unit.id) === chosen)}
      />
    </>
  );
}
