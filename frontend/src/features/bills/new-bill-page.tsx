import { Link } from "@tanstack/react-router";

import { Page, RecordState } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useBillTemplates } from "@/features/bill-templates/api";
import type { BillTemplate } from "@/features/bill-templates/types";

import { useLatestBill } from "./api";
import { BillEditor } from "./bill-editor";
import { blankForm, carryForward } from "./bill-form";

/** Logging a bill on the `chosen` template, or on the only one there is; else it asks which. */
export function NewBillPage({ chosen }: { chosen?: number }) {
  const templates = useBillTemplates();
  if (!templates.data) return <RecordState query={templates} missing="No templates" />;

  const template =
    templates.data.find((other) => other.id === chosen) ??
    (templates.data.length === 1 ? templates.data[0] : undefined);
  if (template) return <NextBill key={template.id} template={template} />;

  return (
    <Page description="Which municipality's template is this bill on?">
      <div className="flex flex-wrap gap-2">
        {templates.data.map((option) => (
          <Button key={option.id} variant={option.is_default ? "default" : "outline"} asChild>
            <Link to="/bills/new" search={{ template: option.id }}>
              {option.name}
            </Link>
          </Button>
        ))}
      </div>
    </Page>
  );
}

/** Starts from the template's latest bill: same units, items and meters, amounts left blank. */
function NextBill({ template }: { template: BillTemplate }) {
  const latest = useLatestBill(template.id);
  if (latest.isPending || latest.error) return <RecordState query={latest} missing="No bills" />;

  const layout = { name: template.name, ...template.definition };
  return (
    <BillEditor
      layout={layout}
      templateId={template.id}
      initial={latest.data ? carryForward(latest.data, layout) : blankForm()}
    />
  );
}
