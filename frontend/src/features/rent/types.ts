/** A unit's monthly rent, invoiced on a chosen day of each month. */
export type RentSchedule = {
  id: number;
  rental_unit: number;
  rental_unit_name: string;
  amount: number;
  description: string;
  /** 1–28, or 0 for the month's last day. */
  issue_day: number;
  due_days: number;
  starts_on: string;
  ends_on: string | null;
  /** The unit's municipal share goes on its rent invoice instead of one of its own. */
  combine_municipal: boolean;
  email_automatically: boolean;
  is_enabled: boolean;
  last_period: string | null;
  next_issue_on: string | null;
  /** Earlier months the rent covers with no rent invoice yet, newest first. */
  past_months: string[];
};

export type RentForm = {
  amount: string;
  description: string;
  issue_day: string;
  due_days: string;
  starts_on: string;
  ends_on: string;
  combine_municipal: boolean;
  email_automatically: boolean;
  is_enabled: boolean;
};

/** The form as the API takes it. */
export type RentBody = Omit<RentForm, "ends_on" | "issue_day" | "due_days"> & {
  rental_unit: number;
  ends_on: string | null;
  issue_day: number;
  due_days: number;
};
