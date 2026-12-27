import { CalendarCog, ChevronDown, CircleCheck, Undo2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useUnpayInvoice } from "./api";
import { PayDialog } from "./pay-dialog";
import type { Invoice } from "./types";

/**
 * Mark paid, or on a paid invoice a menu to change its payment or mark it unpaid. Clicks stop
 * here, so a clickable row around it doesn't open too.
 */
export function PaymentControl({
  invoice,
  compact,
}: {
  invoice: Invoice;
  /** Only the icon on a small screen. */
  compact?: boolean;
}) {
  const [paying, setPaying] = useState(false);
  const unpay = useUnpayInvoice();
  return (
    <span className="inline-flex" onClick={(e) => e.stopPropagation()}>
      {invoice.paid_on ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`${invoice.number} is paid: change or mark unpaid`}
              className="text-emerald-700 dark:text-emerald-400"
            >
              <CircleCheck />
              <span className="hidden md:inline">Paid</span>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => setPaying(true)}>
              <CalendarCog /> Change payment
            </DropdownMenuItem>
            <DropdownMenuItem disabled={unpay.isPending} onClick={() => unpay.mutate(invoice)}>
              <Undo2 /> Mark unpaid
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Mark ${invoice.number} paid`}
          onClick={() => setPaying(true)}
        >
          <CircleCheck />
          <span className={compact ? "hidden md:inline" : undefined}>Mark paid</span>
        </Button>
      )}
      {paying && <PayDialog invoice={invoice} onClose={() => setPaying(false)} />}
    </span>
  );
}
