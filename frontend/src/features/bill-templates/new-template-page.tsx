import { RecordState } from "@/components/page";

import { useBillTemplates } from "./api";
import { TemplateBuilder } from "./template-builder";

/** Starts from a copy of the template chosen (`from`), or of the default. */
export function NewTemplatePage({ from }: { from?: number }) {
  const templates = useBillTemplates();
  if (!templates.data) return <RecordState query={templates} missing="No templates" />;

  const source =
    templates.data.find((template) => template.id === from) ??
    templates.data.find((template) => template.is_default);
  return (
    <TemplateBuilder
      key={source?.id}
      initial={{
        name: from !== undefined && source ? `${source.name} copy` : "",
        is_default: false,
        definition: source?.definition ?? { bill_fields: [], sections: [] },
      }}
    />
  );
}
