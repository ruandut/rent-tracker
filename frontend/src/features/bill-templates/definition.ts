import {
  LINE_BUILTINS,
  type TemplateField,
  type TemplateItem,
  type TemplateSection,
} from "./types";

let made = 0;
/** A key for a new field or service, which bills keep even when it's relabelled. */
const newKey = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${++made}`;

/** The list with one item moved up or down, if there's room. */
export const moved = <T>(list: T[], index: number, by: number) => {
  const to = index + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
};

export const replaced = <T>(list: T[], index: number, value: T) =>
  list.map((item, i) => (i === index ? value : item));

export const without = <T>(list: T[], index: number) => list.filter((_, i) => i !== index);

/** A built-in field, as it starts out on a template. */
export const builtinField = (
  key: string,
  builtin: (typeof LINE_BUILTINS)[string],
): TemplateField => ({
  key,
  label: builtin.label,
  type: builtin.type,
  required: false,
  usage_only: builtin.usage_only ?? false,
});

export const newField = (): TemplateField => ({
  key: newKey("custom"),
  label: "New field",
  type: "text",
  required: false,
  usage_only: false,
});

export const newItem = (): TemplateItem => ({
  label: "New item",
  charge_type: "basic",
  allocation: null,
});

export const newSection = (): TemplateSection => ({
  key: newKey("section"),
  label: "New service",
  destination: "other",
  allocation: { to: "split" },
  usage_unit: "",
  fields: [builtinField("vat", LINE_BUILTINS.vat)],
  items: [],
});
