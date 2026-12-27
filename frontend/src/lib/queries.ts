import {
  keepPreviousData,
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { api, send } from "@/lib/api";
import { useFilterParams } from "@/stores/filters";

/**
 * What every feature's `api.ts` is built from. Components don't use these: they call the hooks
 * their feature names, such as `useUnits()`.
 */
const withParams = (path: string, params: Record<string, string>) => {
  const qs = new URLSearchParams(params).toString();
  return qs ? `${path}?${qs}` : path;
};

/**
 * One endpoint's answer, filtered by the shared date range + unit (and any `extra` params).
 * keepPreviousData: changing a filter keeps the current rows on screen until the new ones land.
 */
export function useFiltered<T>(resource: string, extra: Record<string, string> = {}) {
  const params = { ...useFilterParams(), ...extra };
  return useQuery({
    queryKey: [resource, params],
    queryFn: () => api<T>(withParams(`/api/${resource}/`, params)),
    placeholderData: keepPreviousData,
  });
}

/** A list, filtered the same way. */
export const useList = <T>(resource: string, extra?: Record<string, string>) =>
  useFiltered<T[]>(resource, extra);

/** Every row, without the shared filters: for pickers that need every option. */
export function useAll<T>(resource: string) {
  return useQuery({ queryKey: [resource, "all"], queryFn: () => api<T[]>(`/api/${resource}/`) });
}

type Action<Vars, Result> = {
  run: (vars: Vars) => Promise<Result>;
  /** What the toast says once it's done; leave it out to say nothing. */
  done?: string | ((result: Result, vars: Vars) => string);
  /** What to load again after it. Left out, everything: every screen's totals are derived. */
  refresh?: QueryKey;
  after?: (result: Result) => void;
  /** Says why it failed in a toast. Off where a dialog shows the error itself. */
  toastError?: boolean;
};

/** A write: it says when it's done, and loads what it changed again. */
export function useAction<Vars = void, Result = unknown>(action: Action<Vars, Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action.run,
    onSuccess: (result, vars) => {
      const { done } = action;
      if (done) toast.success(typeof done === "string" ? done : done(result, vars));
      action.after?.(result);
      void queryClient.invalidateQueries(action.refresh && { queryKey: action.refresh });
    },
    onError: (error) => {
      if (action.toastError) toast.error(error.message);
    },
  });
}

/** A record's fields to save: with an id it's updated, without one it's added. */
export type Saving<Body> = Body & { id?: number };

export const useSave = <Body extends object>(resource: string, label: string) =>
  useAction({
    run: ({ id, ...body }: Saving<Body>) =>
      id ? send("PATCH", `/api/${resource}/${id}/`, body) : send("POST", `/api/${resource}/`, body),
    done: (_result, vars) => `${label} ${vars.id ? "updated" : "added"}`,
  });

export const useRemove = (resource: string, label: string) =>
  useAction({
    run: (id: number) => send("DELETE", `/api/${resource}/${id}/`),
    done: `${label} deleted`,
    toastError: true,
  });
