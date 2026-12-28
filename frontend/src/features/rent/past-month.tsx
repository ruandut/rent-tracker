import { useState } from "react";

import { Field, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { formatMonth } from "@/lib/format";

import { useInvoicePastMonth } from "./api";
import type { RentSchedule } from "./types";

/** Makes the rent invoice for an earlier month the worker never invoiced, on its own. */
export function PastMonth({ schedule }: { schedule: RentSchedule }) {
  const [picked, setPicked] = useState("");
  const month = schedule.past_months.includes(picked) ? picked : schedule.past_months[0];
  const make = useInvoicePastMonth(schedule.id);
  return (
    <div className="grid gap-2 border-t pt-4">
      <Field label="Invoice a past month" htmlFor="r-past">
        <div className="flex gap-2">
          <NativeSelect
            id="r-past"
            className="min-w-0 flex-1"
            value={month}
            onChange={(e) => setPicked(e.target.value)}
          >
            {schedule.past_months.map((period) => (
              <option key={period} value={period}>
                {formatMonth(period)}
              </option>
            ))}
          </NativeSelect>
          <Button
            type="button"
            variant="outline"
            disabled={make.isPending}
            onClick={() => make.mutate(month)}
          >
            {make.isPending ? "Making…" : "Make invoice"}
          </Button>
        </div>
      </Field>
      <p className="text-xs text-muted-foreground">
        Earlier months with no rent invoice yet. It's dated on that month's invoice day, with the
        rent alone, and isn't emailed. Mark it paid on the Invoices page.
      </p>
    </div>
  );
}
