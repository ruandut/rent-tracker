import { RecordState } from "@/components/page";

import { useBillTemplate } from "./api";
import { TemplateBuilder } from "./template-builder";

export function TemplatePage({ id }: { id: string }) {
  const { data: template, ...query } = useBillTemplate(id);
  if (!template) return <RecordState query={query} missing="This template doesn't exist" />;
  return <TemplateBuilder key={template.id} template={template} initial={template} />;
}
