import { NativeSelect } from "@/components/form";

/** Named ways to narrow a list that's already loaded: "Unpaid", "Settled"… */
export type Views<Row> = Record<string, { label: string; keep: (row: Row) => boolean }>;

export function ViewSelect<Row>({
  views,
  value,
  onChange,
}: {
  views: Views<Row>;
  value: string;
  onChange: (view: string) => void;
}) {
  return (
    <NativeSelect
      aria-label="Show"
      className="w-auto justify-self-start"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {Object.entries(views).map(([key, { label }]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </NativeSelect>
  );
}
