import { useAll, useList, useRemove, useSave } from "@/lib/queries";

import type { PaymentMethod, PaymentMethodForm } from "./types";

const PAYMENT_METHODS = "payment-methods";

/** Those in the filters' range, with their totals for it. */
export const usePaymentMethods = () => useList<PaymentMethod>(PAYMENT_METHODS);

export const useAllPaymentMethods = () => useAll<PaymentMethod>(PAYMENT_METHODS);

export const useSavePaymentMethod = () =>
  useSave<PaymentMethodForm>(PAYMENT_METHODS, "Payment method");
export const useRemovePaymentMethod = () => useRemove(PAYMENT_METHODS, "Payment method");
