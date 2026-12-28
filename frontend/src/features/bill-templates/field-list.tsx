import { CheckField, LabelOptions, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";

import { builtinField, moved, newField, replaced, without } from "./definition";
import { RowButtons } from "./row-buttons";
import { FIELD_TYPES, type FieldType, LINE_BUILTINS, type TemplateField } from "./types";

/** The fields of a bill header or a service. Built-ins can be relabelled, moved or dropped. */
export function FieldList({
  fields,
  builtins,
  locked,
  showUsageOnly,
  onChange,
}: {
  fields: TemplateField[];
  builtins: typeof LINE_BUILTINS;
  /** The key of a field that has to stay. */
  locked?: string;
  showUsageOnly?: boolean;
  onChange: (fields: TemplateField[]) => void;
}) {
  const absent = Object.entries(builtins).filter(
    ([key]) => !fields.some((field) => field.key === key),
  );
  const add = (key: string) =>
    onChange([...fields, key === "custom" ? newField() : builtinField(key, builtins[key])]);

  return (
    <div className="grid gap-2">
      {fields.map((field, index) => {
        const builtin = field.key in builtins;
        const isLocked = field.key === locked;
        const change = (update: Partial<TemplateField>) =>
          onChange(replaced(fields, index, { ...field, ...update }));
        return (
          <div key={field.key} className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Field label"
              className="min-w-40 flex-1"
              required
              value={field.label}
              onChange={(e) => change({ label: e.target.value })}
            />
            <NativeSelect
              aria-label="Field type"
              className="w-auto"
              disabled={builtin}
              title={builtin ? "Built-in fields keep their type" : undefined}
              value={field.type}
              onChange={(e) => change({ type: e.target.value as FieldType })}
            >
              <LabelOptions labels={FIELD_TYPES} />
            </NativeSelect>
            <CheckField
              label="Required"
              checked={field.required}
              disabled={isLocked}
              onChange={(required) => change({ required })}
            />
            {showUsageOnly && (
              <CheckField
                label="Usage lines only"
                checked={field.usage_only}
                onChange={(usage_only) => change({ usage_only })}
              />
            )}
            <RowButtons
              name="field"
              locked={isLocked ? "Bills are told apart by this field" : undefined}
              onMove={(by) => onChange(moved(fields, index, by))}
              onRemove={() => onChange(without(fields, index))}
            />
          </div>
        );
      })}
      <NativeSelect
        aria-label="Add a field"
        className="w-auto justify-self-start"
        value=""
        onChange={(e) => add(e.target.value)}
      >
        <option value="" disabled>
          Add a field…
        </option>
        <option value="custom">Custom field</option>
        {absent.map(([key, builtin]) => (
          <option key={key} value={key}>
            {builtin.label}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
