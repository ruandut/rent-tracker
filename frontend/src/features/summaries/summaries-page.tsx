import { Plus } from "lucide-react";

import { EmptyState, flexCell, ListState, ListTable, Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";

import { useDeliverySettings, useSummaries } from "./api";
import { DeliverySettingsForm } from "./delivery-settings-form";
import { SendButton } from "./send-button";
import { SummaryDialog, useSummaryDialog } from "./summary-dialog";
import { SUMMARY_FREQUENCIES } from "./types";

export function SummariesPage() {
  const query = useSummaries();
  const rows = query.data;
  const settings = useDeliverySettings();
  const dialog = useSummaryDialog();

  return (
    <Page
      description="Get the account balance and totals to date, by email or Telegram, on a schedule."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add summary
        </Button>
      }
    >
      <ListState
        query={query}
        rows={rows}
        skeletonRows={3}
        empty={
          <EmptyState title="No summaries yet">
            Set up email or Telegram below, then add your first summary.
          </EmptyState>
        }
      >
        {(rows) => (
          <ListTable>
            <TableHeader>
              <TableRow>
                <TableHead>Summary</TableHead>
                <TableHead className="hidden md:table-cell">Repeats</TableHead>
                <TableHead>Next send</TableHead>
                <TableHead className="hidden lg:table-cell">Last sent</TableHead>
                <TableHead />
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
                    <div className="truncate font-medium">{row.name}</div>
                    {/* An error takes the second line so the row keeps its height. */}
                    {row.last_error ? (
                      <div className="truncate text-xs text-destructive" title={row.last_error}>
                        {row.last_error}
                      </div>
                    ) : (
                      <div className="truncate text-xs text-muted-foreground">
                        {row.channel === "email" ? "Email" : "Telegram"} · {row.recipient}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {SUMMARY_FREQUENCIES[row.frequency]}
                  </TableCell>
                  <TableCell>
                    {row.is_enabled && row.next_run_at ? (
                      formatDateTime(row.next_run_at)
                    ) : (
                      <Badge variant="outline">Off</Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">
                    {row.last_sent_at ? formatDateTime(row.last_sent_at) : "Never"}
                  </TableCell>
                  <TableCell className="text-right">
                    <SendButton id={row.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ListTable>
        )}
      </ListState>

      {settings.data && <DeliverySettingsForm saved={settings.data} />}

      <SummaryDialog dialog={dialog} />
    </Page>
  );
}
