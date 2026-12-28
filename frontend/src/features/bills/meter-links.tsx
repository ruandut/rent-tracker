import { NativeSelect, RecordOptions } from "@/components/form";
import { useLinkMeter } from "@/features/meters/api";
import { useAllUnits } from "@/features/units/api";
import { UTILITY_KINDS } from "@/features/utilities/types";

import type { BillPdfMeter } from "./types";

/** The bill's meters and their units, with a picker for each one not linked yet. */
export function MeterLinks({
  meters,
  onLinked,
}: {
  meters: BillPdfMeter[];
  onLinked: (meters: BillPdfMeter[]) => void;
}) {
  const units = useAllUnits().data ?? [];
  const link = useLinkMeter();
  const linkTo = ({ usage: _usage, ...meter }: BillPdfMeter, rental_unit: number) =>
    link.mutate(
      { ...meter, rental_unit },
      {
        onSuccess: () =>
          onLinked(
            meters.map((other) =>
              other.number === meter.number ? { ...other, rental_unit } : other,
            ),
          ),
      },
    );
  const unlinked = meters.filter((meter) => meter.rental_unit === null).length;
  const name = (id: number) => units.find((unit) => unit.id === id)?.name ?? "Unknown unit";

  return (
    <div className="grid gap-2 rounded-lg bg-muted/50 p-3">
      <p className="text-muted-foreground">
        {unlinked
          ? `Link ${unlinked === meters.length ? "each meter" : `the ${unlinked} new ${unlinked === 1 ? "meter" : "meters"}`} to its unit, and the bill is split between them.`
          : "Split between units by these meters. Change them under Meters."}
      </p>
      <ul className="grid gap-1.5">
        {meters.map((meter) => (
          <li
            key={meter.number}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2"
          >
            <span className="min-w-0 truncate">
              {UTILITY_KINDS[meter.kind]}{" "}
              <span className="font-medium tabular-nums">{meter.number}</span>
              <span className="text-muted-foreground">
                {meter.prepaid ? " · prepaid" : ""}
                {meter.connection ? ` · ${meter.connection}` : ""}
                {meter.usage !== null ? ` · ${meter.usage} kL` : ""}
              </span>
            </span>
            {meter.rental_unit !== null ? (
              <span className="truncate text-right">{name(meter.rental_unit)}</span>
            ) : (
              <NativeSelect
                aria-label={`Unit for meter ${meter.number}`}
                value=""
                disabled={link.isPending}
                onChange={(e) => linkTo(meter, Number(e.target.value))}
              >
                <option value="" disabled>
                  Link to unit…
                </option>
                <RecordOptions rows={units.filter((unit) => unit.is_active)} />
              </NativeSelect>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
