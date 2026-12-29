import { Plus } from "lucide-react";

import { useCrudDialog } from "@/components/crud-dialog";
import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { useStatementTemplates } from "./api";
import { toForm } from "./definition";
import { StatementTemplateDialog } from "./statement-template-dialog";
import type { StatementTemplate, StatementTemplateForm } from "./types";

export function StatementTemplatesPage() {
  const query = useStatementTemplates();
  const dialog = useCrudDialog<StatementTemplate, StatementTemplateForm>(toForm);

  return (
    <Page
      description="Each bank's statement layout, for importing its PDFs."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> New template
        </Button>
      }
    >
      <ListState query={query} rows={query.data} empty={<EmptyState title="No templates yet" />}>
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead>
                <TableHead>Date format</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={flexCell}>
                    {row.name}{" "}
                    {row.is_default && (
                      <Badge variant="secondary" className="align-top">
                        Default
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{row.definition.date_format}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>
      <StatementTemplateDialog dialog={dialog} />
    </Page>
  );
}
