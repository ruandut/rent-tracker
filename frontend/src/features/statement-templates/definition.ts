import type { StatementTemplate, StatementTemplateBody, StatementTemplateForm } from "./types";

/** The reader's date formats (apps/statements/reader.py). */
export const DATE_FORMATS = [
  "DD MMM YY",
  "DD MMM YYYY",
  "DD/MM/YY",
  "DD/MM/YYYY",
  "DD-MM-YYYY",
  "YYYY-MM-DD",
  "YYYY/MM/DD",
];

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export const toForm = (row?: StatementTemplate): StatementTemplateForm => ({
  name: row?.name ?? "",
  is_default: row?.is_default ?? false,
  recognise: row?.definition.recognise.join("\n") ?? "",
  date_format: row?.definition.date_format ?? DATE_FORMATS[0],
  opening_label: row?.definition.opening_label ?? "",
  account_label: row?.definition.account_label ?? "",
  from_label: row?.definition.from_label ?? "",
  to_label: row?.definition.to_label ?? "",
  payments_label: row?.definition.payments_label ?? "",
  deposits_label: row?.definition.deposits_label ?? "",
  transfer_words: row?.definition.transfer_words.join("\n") ?? "",
});

export const toBody = ({
  name,
  is_default,
  recognise,
  transfer_words,
  ...labels
}: StatementTemplateForm): StatementTemplateBody => ({
  name,
  is_default,
  definition: { ...labels, recognise: lines(recognise), transfer_words: lines(transfer_words) },
});
