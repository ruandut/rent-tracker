import { Check } from "lucide-react";

import { colorClass } from "@/components/tag-pill";
import { useAllTags } from "@/features/tags/api";
import { cn } from "@/lib/utils";

export function TagPicker({
  value,
  onChange,
}: {
  value: number[];
  onChange: (tags: number[]) => void;
}) {
  const tags = useAllTags();
  const toggle = (id: number) =>
    onChange(value.includes(id) ? value.filter((tag) => tag !== id) : [...value, id]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.data?.map((tag) => {
        const on = value.includes(tag.id);
        return (
          <button
            key={tag.id}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(tag.id)}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
              on
                ? cn(colorClass(tag.color), "border-transparent")
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            {on && <Check className="size-3" />}
            {tag.name}
          </button>
        );
      })}
      {tags.data?.length === 0 && (
        <span className="text-sm text-muted-foreground">No tags yet.</span>
      )}
    </div>
  );
}
