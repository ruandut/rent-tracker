import { useAllBeneficiaries } from "@/features/beneficiaries/api";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { useAllTags } from "@/features/tags/api";

/** What the table's rows call the records a line points at. */
export function useNames() {
  const tags = useAllTags();
  const accounts = useAllPaymentMethods();
  const people = useAllBeneficiaries();
  const account = (id: string) => accounts.data?.find((row) => String(row.id) === id)?.name ?? "…";
  return {
    tags: (ids: number[]) => tags.data?.filter((tag) => ids.includes(tag.id)) ?? [],
    beneficiary: (id: string) => people.data?.find((row) => String(row.id) === id)?.name,
    transfer: (from: string, to: string) => `${account(from)} → ${account(to)}`,
  };
}

export type Names = ReturnType<typeof useNames>;
