import { CalendarRange } from "lucide-react";

import { useIsMobile } from "@/hooks/use-mobile";

import { FromInput, PresetSelect, ToInput, UnitSelect, useFilterState } from "./filter-inputs";
import { MobileFilter } from "./mobile-filter";

/**
 * Date range + rental unit, shared by every screen (kept in the Zustand filters store).
 * Inline on larger screens; on a phone it's one button that opens the controls in a modal.
 */
export function FilterBar() {
  return useIsMobile() ? <MobileFilter /> : <InlineFilter />;
}

function InlineFilter() {
  const { filters } = useFilterState();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border p-2">
      <CalendarRange className="size-4 text-muted-foreground" />
      <PresetSelect className="w-auto" />
      {filters.preset !== "all" && (
        <div className="flex items-center gap-1">
          <FromInput className="w-36" />
          <span className="text-muted-foreground">–</span>
          <ToInput className="w-36" />
        </div>
      )}
      <UnitSelect className="w-auto" />
    </div>
  );
}
