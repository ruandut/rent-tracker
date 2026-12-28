import { ArrowDown, ArrowUp, X } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Moves a row up or down its list, or takes it off. */
export function RowButtons({
  name,
  onMove,
  onRemove,
  locked,
}: {
  /** What the row is, for its Remove button. */
  name: string;
  onMove: (by: number) => void;
  onRemove: () => void;
  /** Why it can't be removed, when it can't. */
  locked?: string;
}) {
  return (
    <div className="flex">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Move up"
        onClick={() => onMove(-1)}
      >
        <ArrowUp />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Move down"
        onClick={() => onMove(1)}
      >
        <ArrowDown />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${name}`}
        disabled={!!locked}
        title={locked}
        onClick={onRemove}
      >
        <X />
      </Button>
    </div>
  );
}
