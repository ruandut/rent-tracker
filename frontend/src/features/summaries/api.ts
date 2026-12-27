import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, send } from "@/lib/api";
import { useAction, useAll, useRemove, useSave } from "@/lib/queries";
import { queryClient } from "@/lib/query-client";

import type { DeliveryForm, DeliverySettings, SummaryForm, SummarySchedule } from "./types";

const SCHEDULES = "notifications/schedules";
const SETTINGS = ["notifications/settings"];
const SETTINGS_URL = "/api/notifications/settings/";

export const useSummaries = () => useAll<SummarySchedule>(SCHEDULES);

export const useSaveSummary = () => useSave<SummaryForm>(SCHEDULES, "Summary");
export const useRemoveSummary = () => useRemove(SCHEDULES, "Summary");

/** Sends a summary now, to see that it arrives. It answers 200 either way, saying which. */
export const useSendSummary = () =>
  useMutation({
    mutationFn: (id: number) =>
      send<{ sent: boolean; error: string }>("POST", `/api/${SCHEDULES}/${id}/test/`),
    onSuccess: (result) =>
      result.sent ? toast.success("Summary sent") : toast.error(result.error),
    onError: (error) => toast.error(error.message),
  });

export const useDeliverySettings = () =>
  useQuery({ queryKey: SETTINGS, queryFn: () => api<DeliverySettings>(SETTINGS_URL) });

/** Whether there's a mail server to send with. */
export function useCanEmail() {
  const { data } = useDeliverySettings();
  return !!(data?.smtp_host && data.from_email);
}

export const useSaveDeliverySettings = () =>
  useAction({
    run: (form: DeliveryForm) => send<DeliverySettings>("PATCH", SETTINGS_URL, form),
    done: "Delivery settings saved",
    after: (saved) => queryClient.setQueryData(SETTINGS, saved),
    refresh: SETTINGS,
  });
