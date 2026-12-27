import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Copy, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { CheckField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";

import { useRemoveBillTemplate, useSaveBillTemplate } from "./api";
import { moved, newSection, replaced, without } from "./definition";
import { FieldList } from "./field-list";
import { SectionCard } from "./section-card";
import {
  BILL_BUILTINS,
  type BillTemplate,
  type BillTemplateDraft,
  type TemplateDefinition,
  type TemplateSection,
} from "./types";

/** A municipality's bill layout: the bill's own fields, then each service's fields and items. */
export function TemplateBuilder({
  template,
  initial,
}: {
  template?: BillTemplate;
  initial: BillTemplateDraft;
}) {
  const [name, setName] = useState(initial.name);
  const [isDefault, setIsDefault] = useState(initial.is_default);
  const [definition, setDefinition] = useState<TemplateDefinition>(initial.definition);
  const [confirming, setConfirming] = useState(false);
  const save = useSaveBillTemplate();
  const remove = useRemoveBillTemplate();
  const navigate = useNavigate();

  const setSections = (sections: TemplateSection[]) => setDefinition({ ...definition, sections });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { id: template?.id, name, is_default: isDefault, definition },
      { onSuccess: () => void navigate({ to: "/templates" }) },
    );
  };

  return (
    <form onSubmit={submit} className="mx-auto grid w-full max-w-6xl gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/templates">
            <ArrowLeft /> Municipal templates
          </Link>
        </Button>
        {template && (
          <Button type="button" variant="outline" asChild>
            <Link to="/templates/new" search={{ from: template.id }}>
              <Copy /> Copy template
            </Link>
          </Button>
        )}
      </div>

      <section className="flex flex-wrap items-end gap-4 rounded-xl border p-4">
        <TextField
          id="t-name"
          label="Template name"
          fieldClassName="min-w-56 flex-1"
          required
          placeholder="The municipality's name"
          value={name}
          onChange={setName}
        />
        <div className="pb-1.5">
          <CheckField
            label="Default template"
            checked={isDefault}
            disabled={initial.is_default}
            onChange={setIsDefault}
          />
        </div>
      </section>

      {template && template.bill_count > 0 && (
        <p className="text-sm text-muted-foreground">
          Changes apply to new bills only. The {template.bill_count} logged on this template keep
          the fields they were entered with.
        </p>
      )}

      <section className="grid gap-3 rounded-xl border p-4">
        <div>
          <h3 className="font-medium">Bill details</h3>
          <p className="text-sm text-muted-foreground">
            The fields at the top of the bill. The month is always there.
          </p>
        </div>
        <FieldList
          fields={definition.bill_fields}
          builtins={BILL_BUILTINS}
          locked="account_number"
          onChange={(bill_fields) => setDefinition({ ...definition, bill_fields })}
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium">Services</h3>
          <p className="text-sm text-muted-foreground">
            Charged to says where a bill PDF's lines go: split between the units (by meter where the
            bill says, otherwise evenly), one unit, or the owner. Journals, like balances moved in
            or a deposit, go to the owner unless a Journal item says otherwise.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSections([...definition.sections, newSection()])}
        >
          <Plus /> Add service
        </Button>
      </div>
      {definition.sections.map((section, index) => (
        <SectionCard
          key={section.key}
          section={section}
          isOnly={definition.sections.length === 1}
          onChange={(next) => setSections(replaced(definition.sections, index, next))}
          onMove={(by) => setSections(moved(definition.sections, index, by))}
          onRemove={() => setSections(without(definition.sections, index))}
        />
      ))}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background px-4 py-3 md:-mx-6 md:px-6">
        <p className="text-sm text-destructive">{save.error?.message}</p>
        <div className="flex gap-2">
          {template && !template.is_default && (
            <Button type="button" variant="destructive" onClick={() => setConfirming(true)}>
              Delete
            </Button>
          )}
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save template"}
          </Button>
        </div>
      </div>

      {template && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title="Delete this template?"
          action="Delete"
          onConfirm={() =>
            remove.mutate(template.id, { onSuccess: () => void navigate({ to: "/templates" }) })
          }
        >
          Bills logged on it stay exactly as they are, but you won't be able to choose it for new
          ones.
        </ConfirmDialog>
      )}
    </form>
  );
}
