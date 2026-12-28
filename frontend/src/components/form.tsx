import type { ComponentProps, ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Native <select> styled to match <Input>: simple, accessible and fine on mobile. */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "native-select h-8 w-full min-w-0 rounded-lg border border-input bg-transparent pl-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 [&>option]:bg-popover",
        className,
      )}
      {...props}
    />
  );
}

type Labelled = { id: string; label: string; hint?: string; fieldClassName?: string };
type Controlled<Element extends "input" | "textarea" | "select"> = Labelled &
  Omit<ComponentProps<Element>, keyof Labelled | "onChange"> & {
    onChange: (value: string) => void;
  };

/** A labelled input. `onChange` gets the value typed. */
export function TextField({
  label,
  hint,
  fieldClassName,
  onChange,
  ...input
}: Controlled<"input">) {
  return (
    <Field label={label} htmlFor={input.id} hint={hint} className={fieldClassName}>
      <Input {...input} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function TextAreaField({
  label,
  hint,
  fieldClassName,
  onChange,
  ...textarea
}: Controlled<"textarea">) {
  return (
    <Field label={label} htmlFor={textarea.id} hint={hint} className={fieldClassName}>
      <Textarea rows={2} {...textarea} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  fieldClassName,
  onChange,
  ...select
}: Controlled<"select">) {
  return (
    <Field label={label} htmlFor={select.id} hint={hint} className={fieldClassName}>
      <NativeSelect {...select} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function CheckField({
  label,
  hint,
  title,
  checked,
  disabled,
  onChange,
}: {
  label: ReactNode;
  hint?: string;
  title?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={cn("flex gap-2 text-sm", hint ? "items-start" : "items-center")}
      title={title}
    >
      <input
        type="checkbox"
        className={cn("size-4 shrink-0 accent-primary", hint && "mt-0.5")}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {hint ? (
        <span className="grid">
          {label}
          <span className="text-xs text-muted-foreground">{hint}</span>
        </span>
      ) : (
        label
      )}
    </label>
  );
}

/** A select's options from a map of value → label. */
export function LabelOptions({ labels }: { labels: Record<string, string> }) {
  return Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

/** A select's options from records, by name. */
export function RecordOptions({ rows }: { rows?: { id: number; name: string }[] }) {
  return rows?.map((row) => (
    <option key={row.id} value={row.id}>
      {row.name}
    </option>
  ));
}

/** What a required select shows until something is chosen. */
export function ChooseOption({ children = "Choose…" }: { children?: ReactNode }) {
  return (
    <option value="" disabled>
      {children}
    </option>
  );
}

/** Options for a nullable foreign key: "" means none. */
export function idOrNull(value: string): number | null {
  return value ? Number(value) : null;
}
