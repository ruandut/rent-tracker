import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";

import { CrudDialog, useCrudDialog } from "@/components/crud-dialog";
import {
  CheckField,
  ChooseOption,
  LabelOptions,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/form";
import { EmptyState, flexCell, Page, TableSkeleton } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAll, useRemove, useSave } from "@/lib/queries";
import { type Meter, METER_KINDS, type MeterKind, type RentalUnit } from "@/lib/types";

export const Route = createFileRoute("/_app/meters/")({
  staticData: { title: "Meters" },
  component: MetersPage,
});

type Form = {
  kind: MeterKind;
  number: string;
  rental_unit: string;
  prepaid: boolean;
  connection: string;
  tariff: string;
  notes: string;
};

const toForm = (row?: Meter): Form => ({
  kind: row?.kind ?? "water",
  number: row?.number ?? "",
  rental_unit: row ? String(row.rental_unit) : "",
  prepaid: row?.prepaid ?? false,
  connection: row?.connection ?? "",
  tariff: row?.tariff ?? "",
  notes: row?.notes ?? "",
});

function MetersPage() {
  const { data: rows, isPending } = useAll<Meter>("meters");
  const units = useAll<RentalUnit>("units");
  const dialog = useCrudDialog<Meter, Form>(toForm);
  const save = useSave<Omit<Form, "rental_unit"> & { id?: number; rental_unit: number }>(
    "meters",
    "Meter",
  );
  const remove = useRemove("meters", "Meter");
  const { form, set, editing } = dialog;

  return (
    <Page
      description="Each municipal meter and the unit it serves. A bill PDF uses these to split its readings and fees between units."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add meter
        </Button>
      }
    >
      {isPending && !rows ? (
        <TableSkeleton rows={3} />
      ) : rows?.length ? (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Meter</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="hidden sm:table-cell">Kind</TableHead>
                <TableHead className="hidden sm:table-cell">Connection</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => dialog.openEdit(row)}
                >
                  <TableCell className={`${flexCell} font-medium tabular-nums`}>
                    {row.number} {row.prepaid && <Badge variant="outline">Prepaid</Badge>}
                  </TableCell>
                  <TableCell className="max-w-32 truncate">{row.rental_unit_name}</TableCell>
                  <TableCell className="hidden sm:table-cell">{METER_KINDS[row.kind]}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {[row.connection, row.tariff].filter(Boolean).join(", ") || "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState title="No meters yet">
          Upload a bill PDF and link its meters from there, or add them here by the number on the
          bill.
        </EmptyState>
      )}

      <CrudDialog
        open={dialog.open}
        onOpenChange={(open) => {
          dialog.setOpen(open);
          if (!open) save.reset();
        }}
        title={editing ? "Edit meter" : "Add meter"}
        description={editing ? "Bills already logged keep the unit they were split to." : undefined}
        onSubmit={() =>
          save.mutate(
            { id: editing?.id, ...form, rental_unit: Number(form.rental_unit) },
            { onSuccess: () => dialog.setOpen(false) },
          )
        }
        saving={save.isPending}
        error={save.error?.message}
        onDelete={editing ? () => remove.mutate(editing.id) : undefined}
        deleteLabel={editing ? `meter ${editing.number}` : undefined}
      >
        <TextField
          id="m-number"
          label="Meter number"
          required
          value={form.number}
          onChange={(value) => set("number", value.trim())}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            id="m-kind"
            label="Kind"
            value={form.kind}
            onChange={(value) => set("kind", value as MeterKind)}
          >
            <LabelOptions labels={METER_KINDS} />
          </SelectField>
          <SelectField
            id="m-unit"
            label="Rental unit"
            required
            value={form.rental_unit}
            onChange={(value) => set("rental_unit", value)}
          >
            <ChooseOption />
            {units.data
              ?.filter((unit) => unit.is_active || String(unit.id) === form.rental_unit)
              .map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
          </SelectField>
          <TextField
            id="m-connection"
            label="Connection size"
            placeholder="20 Amps"
            value={form.connection}
            onChange={(value) => set("connection", value)}
          />
          <TextField
            id="m-tariff"
            label="Tariff"
            value={form.tariff}
            onChange={(value) => set("tariff", value)}
          />
        </div>
        <CheckField
          label="Prepaid"
          checked={form.prepaid}
          onChange={(value) => set("prepaid", value)}
        />
        <TextAreaField
          id="m-notes"
          label="Notes"
          value={form.notes}
          onChange={(value) => set("notes", value)}
        />
      </CrudDialog>
    </Page>
  );
}
