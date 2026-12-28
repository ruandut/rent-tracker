import type { UtilityKind } from "@/features/utilities/types";

/** A municipal meter and the rental unit it serves, so bill PDFs can split by unit. */
export type Meter = {
  id: number;
  kind: UtilityKind;
  number: string;
  rental_unit: number;
  rental_unit_name: string;
  prepaid: boolean;
  connection: string;
  tariff: string;
  notes: string;
};

export type MeterForm = {
  kind: UtilityKind;
  number: string;
  rental_unit: string;
  prepaid: boolean;
  connection: string;
  tariff: string;
  notes: string;
};

/** The form as the API takes it. */
export type MeterBody = Omit<MeterForm, "rental_unit"> & { rental_unit: number };
