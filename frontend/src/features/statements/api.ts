import { useMutation } from "@tanstack/react-query";

import { send, upload } from "@/lib/api";
import { useAction } from "@/lib/queries";
import { formatCount } from "@/lib/format";

import type { ImportBody, StatementReview } from "./types";

/** Reads a statement into what the ledger would look like. Nothing is saved. */
export const useReadStatement = () =>
  useMutation({
    mutationFn: ({ file, account }: { file: File; account?: string }) =>
      upload<StatementReview>("/api/statements/read/", {
        file,
        ...(account && { payment_method: account }),
      }),
  });

export const useImportStatement = () =>
  useAction({
    run: (body: ImportBody) => send<{ created: number }>("POST", "/api/statements/import/", body),
    done: ({ created }) =>
      created
        ? `${formatCount(created, "transaction")} imported`
        : "Nothing imported. The removed lines won't come back.",
  });
