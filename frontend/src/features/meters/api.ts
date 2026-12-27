import { useAll, useRemove, useSave } from "@/lib/queries";

import type { Meter, MeterBody } from "./types";

const METERS = "meters";

export const useMeters = () => useAll<Meter>(METERS);

export const useSaveMeter = () => useSave<MeterBody>(METERS, "Meter");
export const useRemoveMeter = () => useRemove(METERS, "Meter");
