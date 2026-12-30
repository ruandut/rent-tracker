export type StatementDefinition = {
  recognise: string[];
  date_format: string;
  opening_label: string;
  account_label: string;
  from_label: string;
  to_label: string;
  payments_label: string;
  deposits_label: string;
  transfer_words: string[];
};

export type StatementTemplate = {
  id: number;
  name: string;
  is_default: boolean;
  definition: StatementDefinition;
};

export type StatementTemplateBody = Omit<StatementTemplate, "id">;

/** The definition as it's typed: the lists one to a line. */
export type StatementTemplateForm = Omit<StatementDefinition, "recognise" | "transfer_words"> & {
  name: string;
  is_default: boolean;
  recognise: string;
  transfer_words: string;
};
