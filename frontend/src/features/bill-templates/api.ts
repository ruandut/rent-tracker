import { useAll, useRemove, useSave } from "@/lib/queries";

import type { BillTemplate, BillTemplateDraft } from "./types";

const BILL_TEMPLATES = "bill-templates";

export const useBillTemplates = () => useAll<BillTemplate>(BILL_TEMPLATES);

export const useSaveBillTemplate = () => useSave<BillTemplateDraft>(BILL_TEMPLATES, "Template");
export const useRemoveBillTemplate = () => useRemove(BILL_TEMPLATES, "Template");
