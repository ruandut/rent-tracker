import { Search } from "lucide-react";
import { useDeferredValue } from "react";

import { NativeSelect, RecordOptions } from "@/components/form";
import { Input } from "@/components/ui/input";
import { useAllBeneficiaries } from "@/features/beneficiaries/api";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { useAllTags } from "@/features/tags/api";
import { useForm } from "@/lib/use-form";

/** How the list is narrowed on top of the shared filters. "" leaves one out. */
const EVERYTHING = { q: "", kind: "", tag: "", beneficiary: "", payment_method: "" };
type Narrow = typeof EVERYTHING;

export function useTransactionFilters() {
  const { form: narrow, set } = useForm<Narrow>(() => EVERYTHING);
  const q = useDeferredValue(narrow.q.trim());
  const params = Object.fromEntries(Object.entries({ ...narrow, q }).filter(([, value]) => value));
  return { narrow, set, params };
}

export function TransactionFilters({
  narrow,
  set,
}: Omit<ReturnType<typeof useTransactionFilters>, "params">) {
  const tags = useAllTags();
  const people = useAllBeneficiaries();
  const methods = useAllPaymentMethods();
  return (
    <div className="flex flex-wrap gap-2">
      <div className="relative min-w-48 flex-1">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-8"
          placeholder="Search description, reference, notes…"
          value={narrow.q}
          onChange={(e) => set("q", e.target.value)}
        />
      </div>
      <NativeSelect
        aria-label="Direction"
        className="w-auto"
        value={narrow.kind}
        onChange={(e) => set("kind", e.target.value)}
      >
        <option value="">In, out &amp; transfers</option>
        <option value="income">Money in</option>
        <option value="expense">Money out</option>
        <option value="transfer">Transfers</option>
      </NativeSelect>
      <NativeSelect
        aria-label="Tag"
        className="w-auto"
        value={narrow.tag}
        onChange={(e) => set("tag", e.target.value)}
      >
        <option value="">All tags</option>
        <RecordOptions rows={tags.data} />
      </NativeSelect>
      <NativeSelect
        aria-label="Beneficiary"
        className="w-auto"
        value={narrow.beneficiary}
        onChange={(e) => set("beneficiary", e.target.value)}
      >
        <option value="">All beneficiaries</option>
        <RecordOptions rows={people.data} />
      </NativeSelect>
      <NativeSelect
        aria-label="Payment method"
        className="w-auto"
        value={narrow.payment_method}
        onChange={(e) => set("payment_method", e.target.value)}
      >
        <option value="">All payment methods</option>
        <RecordOptions rows={methods.data} />
      </NativeSelect>
    </div>
  );
}
