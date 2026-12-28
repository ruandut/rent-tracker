export type UtilityKind = "water" | "electricity";

export const UTILITY_KINDS: Record<UtilityKind, string> = {
  water: "Water",
  electricity: "Electricity",
};

/** What each one's usage is measured in. */
export const UTILITY_UNITS: Record<UtilityKind, string> = { water: "kL", electricity: "kWh" };

export type UtilityReading = {
  id: number;
  rental_unit: number;
  rental_unit_name: string;
  kind: UtilityKind;
  period: string;
  meter_reading: number | null;
  usage: number | null;
  cost: number | null;
  notes: string;
  bill: number | null;
};

export type ReadingForm = {
  rental_unit: string;
  kind: UtilityKind;
  month: string;
  meter_reading: string;
  usage: string;
  cost: string;
  notes: string;
};

/** The form as the API takes it. */
export type ReadingBody = {
  rental_unit: number;
  kind: UtilityKind;
  period: string;
  meter_reading: string | null;
  usage: string;
  cost: string | null;
  notes: string;
};
