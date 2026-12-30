import { useAll, useRemove, useSave } from "@/lib/queries";

import type { StatementTemplate, StatementTemplateBody } from "./types";

const STATEMENT_TEMPLATES = "statement-templates";

export const useStatementTemplates = () => useAll<StatementTemplate>(STATEMENT_TEMPLATES);

export const useSaveStatementTemplate = () =>
  useSave<StatementTemplateBody>(STATEMENT_TEMPLATES, "Template");
export const useRemoveStatementTemplate = () => useRemove(STATEMENT_TEMPLATES, "Template");
