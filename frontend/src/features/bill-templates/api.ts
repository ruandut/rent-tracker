import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { useAll, useRemove, useSave } from "@/lib/queries";

import type { BillTemplate, BillTemplateDraft } from "./types";

const BILL_TEMPLATES = "bill-templates";

export const useBillTemplates = () => useAll<BillTemplate>(BILL_TEMPLATES);

export const useSaveBillTemplate = () => useSave<BillTemplateDraft>(BILL_TEMPLATES, "Template");
export const useRemoveBillTemplate = () => useRemove(BILL_TEMPLATES, "Template");

/** One template. The builder holds unsaved edits, so it isn't loaded again on focus. */
export const useBillTemplate = (id: string) =>
  useQuery({
    queryKey: [BILL_TEMPLATES, "detail", id],
    queryFn: () => api<BillTemplate>(`/api/bill-templates/${id}/`),
    refetchOnWindowFocus: false,
  });
