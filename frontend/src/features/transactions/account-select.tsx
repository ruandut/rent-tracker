import { ChooseOption, SelectField } from "@/components/form";
import { useAllPaymentMethods } from "@/features/payment-methods/api";

/** One of the accounts still in use, or the one already chosen. */
export function AccountSelect({
  exclude,
  ...select
}: {
  id: string;
  label: string;
  value: string;
  /** The account money is moving from, when choosing where it goes. */
  exclude?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const methods = useAllPaymentMethods();
  return (
    <SelectField required {...select}>
      <ChooseOption />
      {methods.data
        ?.filter((m) => (m.is_active || String(m.id) === select.value) && String(m.id) !== exclude)
        .map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.last4 ? ` ••${m.last4}` : ""}
          </option>
        ))}
    </SelectField>
  );
}
