import { Send } from "lucide-react";

import { Button } from "@/components/ui/button";

import { useSendSummary } from "./api";

/** Sends a summary now. */
export function SendButton({ id }: { id: number }) {
  const summary = useSendSummary();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={summary.isPending}
      onClick={(e) => {
        e.stopPropagation();
        summary.mutate(id);
      }}
    >
      <Send />
      <span className="sr-only sm:not-sr-only">{summary.isPending ? "Sending…" : "Send now"}</span>
    </Button>
  );
}
