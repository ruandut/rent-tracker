import { send } from "@/lib/api";
import { useAction, useAll, useRemove, useSave } from "@/lib/queries";

import type { Meter, MeterBody } from "./types";

const METERS = "meters";

export const useMeters = () => useAll<Meter>(METERS);

export const useSaveMeter = () => useSave<MeterBody>(METERS, "Meter");
export const useRemoveMeter = () => useRemove(METERS, "Meter");

/** Links a meter a bill printed to its unit, while the bill is being entered. */
export const useLinkMeter = () =>
  useAction({
    run: (meter: Omit<MeterBody, "notes">) => send<Meter>("POST", "/api/meters/", meter),
    refresh: [METERS],
    toastError: true,
  });
