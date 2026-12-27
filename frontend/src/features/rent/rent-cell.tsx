import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";

import { issueDayLabel } from "./issue-day";
import type { RentSchedule } from "./types";

/** The unit's rent and invoice day, or a button to set it. Opens the rent dialog, not the unit. */
export function RentCell({ schedule, onOpen }: { schedule?: RentSchedule; onOpen: () => void }) {
  return (
    <Button
      type="button"
      variant={schedule ? "ghost" : "outline"}
      size="sm"
      className="-ml-2"
      title={schedule ? "Change the rent" : "Set the rent"}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      {schedule ? (
        <span className={schedule.is_enabled ? "" : "text-muted-foreground line-through"}>
          <span className="tabular-nums">{formatMoney(schedule.amount)}</span>
          <span className="hidden text-muted-foreground md:inline">
            {" "}
            · {issueDayLabel(schedule.issue_day)}
          </span>
        </span>
      ) : (
        <>
          <Plus /> Rent
        </>
      )}
    </Button>
  );
}
