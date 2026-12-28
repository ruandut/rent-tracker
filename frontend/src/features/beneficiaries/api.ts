import { useAll, useList, useRemove, useSave } from "@/lib/queries";

import type { Beneficiary, BeneficiaryForm } from "./types";

const BENEFICIARIES = "beneficiaries";

/** Those in the filters' range, with their totals for it. */
export const useBeneficiaries = () => useList<Beneficiary>(BENEFICIARIES);

export const useAllBeneficiaries = () => useAll<Beneficiary>(BENEFICIARIES);

export const useSaveBeneficiary = () => useSave<BeneficiaryForm>(BENEFICIARIES, "Beneficiary");
export const useRemoveBeneficiary = () => useRemove(BENEFICIARIES, "Beneficiary");
