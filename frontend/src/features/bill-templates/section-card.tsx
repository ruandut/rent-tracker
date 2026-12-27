import { Field, LabelOptions, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";

import { AllocationSelect } from "./allocation-select";
import { FieldList } from "./field-list";
import { ItemList } from "./item-list";
import { RowButtons } from "./row-buttons";
import { type Destination, DESTINATIONS, LINE_BUILTINS, type TemplateSection } from "./types";

export function SectionCard({
  section,
  isOnly,
  onChange,
  onMove,
  onRemove,
}: {
  section: TemplateSection;
  isOnly: boolean;
  onChange: (section: TemplateSection) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const change = (update: Partial<TemplateSection>) => onChange({ ...section, ...update });
  return (
    <section className="grid gap-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Service name" className="min-w-48 flex-1">
          <Input
            aria-label="Service name"
            required
            value={section.label}
            onChange={(e) => change({ label: e.target.value })}
          />
        </Field>
        <Field label="Charged to">
          <AllocationSelect
            value={section.allocation ?? { to: "split" }}
            onChange={(allocation) => allocation && change({ allocation })}
          />
        </Field>
        <Field label="Recorded under">
          <NativeSelect
            aria-label="Recorded under"
            value={section.destination}
            onChange={(e) => change({ destination: e.target.value as Destination })}
          >
            <LabelOptions labels={DESTINATIONS} />
          </NativeSelect>
        </Field>
        <Field label="Usage unit" className="w-24">
          <Input
            aria-label="Usage unit"
            placeholder="kL"
            value={section.usage_unit}
            onChange={(e) => change({ usage_unit: e.target.value })}
          />
        </Field>
        <RowButtons
          name="service"
          onMove={onMove}
          onRemove={onRemove}
          locked={isOnly ? "A template needs at least one service" : undefined}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="grid content-start gap-2">
          <h4 className="text-sm font-medium">Fields on each line</h4>
          <p className="text-xs text-muted-foreground">
            Description, charge type and amount are always there.
          </p>
          <FieldList
            fields={section.fields}
            builtins={LINE_BUILTINS}
            showUsageOnly
            onChange={(fields) => change({ fields })}
          />
        </div>
        <div className="grid content-start gap-2">
          <h4 className="text-sm font-medium">Quick-add items</h4>
          <p className="text-xs text-muted-foreground">
            Buttons for what this service usually bills.
          </p>
          <ItemList items={section.items} onChange={(items) => change({ items })} />
        </div>
      </div>
    </section>
  );
}
