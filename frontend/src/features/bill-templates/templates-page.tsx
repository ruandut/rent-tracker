import { Link, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";

import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { useBillTemplates } from "./api";

export function TemplatesPage() {
  const query = useBillTemplates();
  const navigate = useNavigate();

  return (
    <Page
      description="Each municipality's bill layout: its fields, its services and where their costs go."
      actions={
        <Button asChild>
          <Link to="/templates/new">
            <Plus /> New template
          </Link>
        </Button>
      }
    >
      <ListState query={query} rows={query.data} empty={<EmptyState title="No templates yet" />}>
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Template</TableHead>
                <TableHead className="text-right">Services</TableHead>
                <TableHead className="text-right">Bills</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() =>
                    void navigate({
                      to: "/templates/$templateId",
                      params: { templateId: String(row.id) },
                    })
                  }
                >
                  <TableCell className={flexCell}>
                    {row.name}{" "}
                    {row.is_default && (
                      <Badge variant="secondary" className="align-top">
                        Default
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.definition.sections.length}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.bill_count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>
    </Page>
  );
}
