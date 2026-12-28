import { type FormEvent, type ReactNode, useId } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** A dialog with a form: its fields, what went wrong, and Cancel and submit buttons. */
export function FormDialog({
  open = true,
  onOpenChange,
  title,
  description,
  submit,
  pending,
  disabled,
  error,
  destructive,
  onSubmit,
  className,
  footer,
  children,
}: {
  open?: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** The submit button's words. */
  submit: ReactNode;
  pending: boolean;
  disabled?: boolean;
  error?: string | null;
  destructive?: boolean;
  onSubmit: () => void;
  className?: string;
  /** Goes at the start of the footer, such as a Delete button. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const formId = useId();
  const send = (e: FormEvent) => {
    e.preventDefault();
    // A dialog is portalled, but React still bubbles its submit to a form it was opened from.
    e.stopPropagation();
    if (!pending) onSubmit();
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("max-h-[90svh] overflow-y-auto sm:max-w-md", className)}
        // Bubbles the same way: a clickable row the dialog was opened from shouldn't open too.
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form id={formId} className="grid grid-cols-[minmax(0,1fr)] gap-4" onSubmit={send}>
          {children}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>
        <DialogFooter className={cn("gap-2", footer && "sm:justify-between")}>
          {footer}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={formId}
              variant={destructive ? "destructive" : "default"}
              disabled={pending || disabled}
            >
              {submit}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
