import { useList, useRemove, useSave } from "@/lib/queries";

import type { ChargeBody, ChargeCategory, MunicipalCharge } from "./types";

const CHARGES = "charges";

/** Those in the filters' range; in one category, or in every one with "". */
export const useCharges = (category: ChargeCategory | "") =>
  useList<MunicipalCharge>(CHARGES, category ? { category } : {});

export const useSaveCharge = () => useSave<ChargeBody>(CHARGES, "Charge");
export const useRemoveCharge = () => useRemove(CHARGES, "Charge");
