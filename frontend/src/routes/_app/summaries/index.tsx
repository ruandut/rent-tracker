import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Mail, Plus, Send } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { CrudDialog, useCrudDialog } from "@/components/crud-dialog";
import { CheckField, LabelOptions, SelectField, TextField } from "@/components/form";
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
import { api } from "@/lib/api";
import { formatDateTime, today } from "@/lib/format";
import { useAll, useRemove, useSave } from "@/lib/queries";
import {
  type DeliverySettings,
  SUMMARY_FREQUENCIES,
  type SummaryChannel,
  type SummaryFrequency,
  type SummarySchedule,
} from "@/lib/types";

export const Route = createFileRoute("/_app/summaries/")({
  staticData: { title: "Summaries" },
  component: SummariesPage,
});

type Form = {
  name: string;
  channel: SummaryChannel;
  recipient: string;
  frequency: SummaryFrequency;
  start_at: string;
  is_enabled: boolean;
};

const toForm = (row?: SummarySchedule): Form => ({
  name: row?.name ?? "",
  channel: row?.channel ?? "email",
  recipient: row?.recipient ?? "",
  frequency: row?.frequency ?? "monthly",
  // The API returns local time with an offset; a datetime-local input wants it without.
  start_at: row ? row.start_at.slice(0, 16) : `${today()}T08:00`,
  is_enabled: row?.is_enabled ?? true,
});

function SummariesPage() {
  const { data: rows, isPending } = useAll<SummarySchedule>("notifications/schedules");
  const dialog = useCrudDialog<SummarySchedule, Form>(toForm);
  const save = useSave<Form & { id?: number }>("notifications/schedules", "Summary");
  const remove = useRemove("notifications/schedules", "Summary");
  const { form, set, editing } = dialog;
  const isEmail = form.channel === "email";

  return (
    <Page
      description="Get the account balance and totals to date, by email or Telegram, on a schedule."
      actions={
        <Button onClick={() => dialog.openNew()}>
          <Plus /> Add summary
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
                    <TestButton id={row.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState title="No summaries yet">
          Set up email or Telegram below, then add your first summary.
        </EmptyState>
      )}

      <DeliveryForm />

      <CrudDialog
        open={dialog.open}
        onOpenChange={(open) => {
          dialog.setOpen(open);
          if (!open) save.reset();
        }}
        title={editing ? "Edit summary" : "Add summary"}
        onSubmit={() =>
          save.mutate({ id: editing?.id, ...form }, { onSuccess: () => dialog.setOpen(false) })
        }
        saving={save.isPending}
        error={save.error?.message}
        onDelete={editing ? () => remove.mutate(editing.id) : undefined}
        deleteLabel={editing?.name}
      >
        <TextField
          id="s-name"
          label="Name"
          required
          placeholder="Month-end summary"
          value={form.name}
          onChange={(value) => set("name", value)}
        />
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <SelectField
            id="s-channel"
            label="Send by"
            value={form.channel}
            onChange={(value) => set("channel", value as SummaryChannel)}
          >
            <option value="email">Email</option>
            <option value="telegram">Telegram</option>
          </SelectField>
          <TextField
            id="s-recipient"
            label={isEmail ? "Email address" : "Telegram chat ID"}
            hint={isEmail ? undefined : "Bots can't message phone numbers. See the steps below."}
            required
            type={isEmail ? "email" : "text"}
            placeholder={isEmail ? "you@example.com" : "123456789"}
            value={form.recipient}
            onChange={(value) => set("recipient", value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            id="s-start"
            label="First send"
            type="datetime-local"
            required
            value={form.start_at}
            onChange={(value) => set("start_at", value)}
          />
          <SelectField
            id="s-frequency"
            label="Repeats"
            value={form.frequency}
            onChange={(value) => set("frequency", value as SummaryFrequency)}
          >
            <LabelOptions labels={SUMMARY_FREQUENCIES} />
          </SelectField>
        </div>
        <CheckField
          label="On"
          checked={form.is_enabled}
          onChange={(value) => set("is_enabled", value)}
        />
      </CrudDialog>
    </Page>
  );
}

function TestButton({ id }: { id: number }) {
  const test = useMutation({
    mutationFn: () =>
      api<{ sent: boolean; error: string }>(`/api/notifications/schedules/${id}/test/`, {
        method: "POST",
      }),
    onSuccess: (result) =>
      result.sent ? toast.success("Summary sent") : toast.error(result.error),
    onError: (error) => toast.error(error.message),
  });

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={test.isPending}
      onClick={(e) => {
        e.stopPropagation();
        test.mutate();
      }}
    >
      <Send />
      <span className="sr-only sm:not-sr-only">{test.isPending ? "Sending…" : "Send now"}</span>
    </Button>
  );
}

type DeliveryFormState = {
  smtp_host: string;
  smtp_port: string;
  smtp_username: string;
  smtp_password: string;
  smtp_use_tls: boolean;
  from_email: string;
  telegram_bot_token: string;
};

// Saved credentials never come back from the API, so those two inputs always start empty.
const toDeliveryForm = (saved: DeliverySettings): DeliveryFormState => ({
  smtp_host: saved.smtp_host,
  smtp_port: String(saved.smtp_port),
  smtp_username: saved.smtp_username,
  smtp_password: "",
  smtp_use_tls: saved.smtp_use_tls,
  from_email: saved.from_email,
  telegram_bot_token: "",
});

function DeliveryForm() {
  const { data } = useQuery({
    queryKey: ["notifications/settings"],
    queryFn: () => api<DeliverySettings>("/api/notifications/settings/"),
  });
  return data ? <DeliveryFields saved={data} /> : null;
}

function DeliveryFields({ saved }: { saved: DeliverySettings }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => toDeliveryForm(saved));
  const set = <K extends keyof DeliveryFormState>(key: K, value: DeliveryFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () =>
      api<DeliverySettings>("/api/notifications/settings/", {
        method: "PATCH",
        body: JSON.stringify(form),
      }),
    onSuccess: (updated) => {
      toast.success("Delivery settings saved");
      queryClient.setQueryData(["notifications/settings"], updated);
      setForm(toDeliveryForm(updated));
    },
  });

  // The saved password only goes to the server it was saved for, so a new one needs it again.
  const passwordNeeded =
    saved.has_smtp_password &&
    form.smtp_host !== "" &&
    (form.smtp_host !== saved.smtp_host ||
      form.smtp_port !== String(saved.smtp_port) ||
      form.smtp_use_tls !== saved.smtp_use_tls);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <form className="grid gap-4 lg:grid-cols-2" onSubmit={submit}>
      <section className="grid content-start gap-4 rounded-xl border p-4">
        <div>
          <h3 className="flex items-center gap-2 font-medium">
            <Mail className="size-4" /> Email
          </h3>
          <p className="text-sm text-muted-foreground">
            The mail server used to send. Your email provider lists these as SMTP settings.
          </p>
        </div>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <TextField
            id="d-host"
            label="SMTP server"
            placeholder="smtp.gmail.com"
            value={form.smtp_host}
            onChange={(value) => set("smtp_host", value)}
          />
          <TextField
            id="d-port"
            label="Port"
            type="number"
            min="1"
            max="65535"
            value={form.smtp_port}
            onChange={(value) => set("smtp_port", value)}
          />
        </div>
        <TextField
          id="d-from"
          label="Send from"
          type="email"
          value={form.from_email}
          onChange={(value) => set("from_email", value)}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            id="d-user"
            label="Username"
            autoComplete="off"
            value={form.smtp_username}
            onChange={(value) => set("smtp_username", value)}
          />
          <TextField
            id="d-password"
            label="Password"
            hint={
              passwordNeeded
                ? "Enter it again to change the mail server."
                : saved.has_smtp_password
                  ? "Saved. Leave blank to keep it."
                  : undefined
            }
            type="password"
            autoComplete="new-password"
            required={passwordNeeded}
            value={form.smtp_password}
            onChange={(value) => set("smtp_password", value)}
          />
        </div>
        <CheckField
          label="Use TLS"
          checked={form.smtp_use_tls}
          onChange={(value) => set("smtp_use_tls", value)}
        />
      </section>

      <section className="grid content-start gap-4 rounded-xl border p-4">
        <div>
          <h3 className="flex items-center gap-2 font-medium">
            <Send className="size-4" /> Telegram
          </h3>
          <p className="text-sm text-muted-foreground">
            Bots can't message a phone number, so summaries go to a chat ID.
          </p>
        </div>
        <TextField
          id="d-token"
          label="Bot token"
          hint={saved.has_telegram_bot_token ? "Saved. Leave blank to keep it." : undefined}
          type="password"
          autoComplete="off"
          placeholder="123456789:AA..."
          value={form.telegram_bot_token}
          onChange={(value) => set("telegram_bot_token", value)}
        />
        <ol className="grid list-decimal gap-1 pl-4 text-sm text-muted-foreground">
          <li>In Telegram, message @BotFather, send /newbot, and paste the token here.</li>
          <li>Open your new bot and press Start. A bot can't message you until you do.</li>
          <li>Message @userinfobot to get your chat ID, and use it on a summary.</li>
          <li>For a group, add the bot to it. Group IDs are negative, like -1001234567890.</li>
        </ol>
      </section>

      <div className="lg:col-span-2">
        {save.error && <p className="mb-2 text-sm text-destructive">{save.error.message}</p>}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save delivery settings"}
        </Button>
      </div>
    </form>
  );
}
