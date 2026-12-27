import { useList, useRemove, useSave } from "@/lib/queries";

import type { ReadingBody, UtilityKind, UtilityReading } from "./types";

const READINGS = "readings";

export const useReadings = (kind: UtilityKind) => useList<UtilityReading>(READINGS, { kind });

export const useSaveReading = () => useSave<ReadingBody>(READINGS, "Reading");
export const useRemoveReading = () => useRemove(READINGS, "Reading");
