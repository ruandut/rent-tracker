import type { Invoice } from "@/features/invoices/types";
import { send } from "@/lib/api";
import { formatMonth } from "@/lib/format";
import { useAction, useAll, useRemove, useSave } from "@/lib/queries";

import type { RentBody, RentSchedule } from "./types";

const RENT_SCHEDULES = "rent-schedules";

export const useRentSchedules = () => useAll<RentSchedule>(RENT_SCHEDULES);

export const useSaveRentSchedule = () => useSave<RentBody>(RENT_SCHEDULES, "Rent");
export const useRemoveRentSchedule = () => useRemove(RENT_SCHEDULES, "Rent");

/** Makes the invoice for a month the rent covers that never got one. */
export const useInvoicePastMonth = (schedule: number) =>
  useAction({
    run: (period: string) =>
      send<Invoice>("POST", `/api/${RENT_SCHEDULES}/${schedule}/invoice-month/`, { period }),
    done: (invoice) => `Invoice ${invoice.number} made for ${formatMonth(invoice.period)}`,
    toastError: true,
  });
