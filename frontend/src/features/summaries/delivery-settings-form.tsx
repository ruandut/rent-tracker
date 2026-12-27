import { Mail, Send } from "lucide-react";
import type { FormEvent } from "react";

import { CheckField, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { useForm } from "@/lib/use-form";

import { useSaveDeliverySettings } from "./api";
import type { DeliveryForm, DeliverySettings } from "./types";

// Saved credentials never come back from the API, so those two inputs always start empty.
const toForm = (saved: DeliverySettings): DeliveryForm => ({
  smtp_host: saved.smtp_host,
  smtp_port: String(saved.smtp_port),
  smtp_username: saved.smtp_username,
  smtp_password: "",
  smtp_use_tls: saved.smtp_use_tls,
  from_email: saved.from_email,
  telegram_bot_token: "",
});

/** How summaries, and invoices, are sent: the mail server and the Telegram bot. */
export function DeliverySettingsForm({ saved }: { saved: DeliverySettings }) {
  const { form, set, setForm } = useForm(() => toForm(saved));
  const save = useSaveDeliverySettings();

  // The saved password only goes to the server it was saved for, so a new one needs it again.
  const passwordNeeded =
    saved.has_smtp_password &&
    form.smtp_host !== "" &&
    (form.smtp_host !== saved.smtp_host ||
      form.smtp_port !== String(saved.smtp_port) ||
      form.smtp_use_tls !== saved.smtp_use_tls);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(form, { onSuccess: (updated) => setForm(toForm(updated)) });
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
