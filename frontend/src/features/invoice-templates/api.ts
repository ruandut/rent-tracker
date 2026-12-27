import { useAll, useRemove, useSave } from "@/lib/queries";

import type { InvoiceTemplate, InvoiceTemplateForm } from "./types";

const INVOICE_TEMPLATES = "invoice-templates";

export const useInvoiceTemplates = () => useAll<InvoiceTemplate>(INVOICE_TEMPLATES);

export const useSaveInvoiceTemplate = () =>
  useSave<InvoiceTemplateForm>(INVOICE_TEMPLATES, "Invoice template");
export const useRemoveInvoiceTemplate = () => useRemove(INVOICE_TEMPLATES, "Invoice template");
