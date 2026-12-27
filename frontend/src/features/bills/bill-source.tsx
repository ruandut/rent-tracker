import { Download, FileUp, ScanText, X } from "lucide-react";
import { useMemo, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { useBillFile, useRemoveBillFile } from "./api";
import type { Bill } from "./types";

const PREVIEWABLE = /^(application\/pdf|image\/)/;

/** The bill itself: its pasted content and the original file, kept in view while typing. */
export function BillSource({
  bill,
  rawText,
  onRawText,
  file,
  onFile,
  onRead,
  reading,
}: {
  bill?: Bill;
  rawText: string;
  onRawText: (value: string) => void;
  file: File | null;
  onFile: (file: File | null) => void;
  /** Fills the form from the chosen PDF, when there is one. */
  onRead?: () => void;
  reading: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const saved = bill?.attachment ?? null;
  const stored = useBillFile(bill, !file);
  const blob = file ?? (saved ? stored.data : undefined);
  const name = file?.name ?? saved?.filename;
  const type = file?.type ?? saved?.content_type ?? "";

  // Not revoked: it's at most one small file per change, released when the page closes.
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);

  const removeStored = useRemoveBillFile(bill?.id);

  return (
    <section className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">The bill</h3>
        <div className="flex flex-wrap items-center gap-1">
          {name && url && (
            <Button type="button" variant="ghost" size="sm" asChild>
              <a href={url} download={name}>
                <Download /> <span className="max-w-40 truncate">{name}</span>
              </a>
            </Button>
          )}
          {name && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove file"
              onClick={() => (file ? onFile(null) : removeStored.mutate())}
            >
              <X />
            </Button>
          )}
          {onRead && (
            <Button type="button" variant="outline" size="sm" disabled={reading} onClick={onRead}>
              <ScanText /> {reading ? "Reading…" : "Fill from PDF"}
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
            <FileUp /> {name ? "Replace file" : "Add file"}
          </Button>
          <input
            ref={input}
            type="file"
            hidden
            aria-label="Bill file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.eml,.html"
            onChange={(e) => {
              onFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      {url &&
        PREVIEWABLE.test(type) &&
        (type.startsWith("image/") ? (
          <img src={url} alt={name} className="max-h-[50svh] w-full rounded-md object-contain" />
        ) : (
          <iframe src={url} title={name} className="h-[50svh] w-full rounded-md border" />
        ))}
      <Textarea
        aria-label="Raw bill content"
        placeholder="Add the bill's PDF to fill the form in, or paste its email here to keep it with this entry."
        className="h-[30svh] resize-y font-mono text-xs whitespace-pre"
        wrap="off"
        value={rawText}
        onChange={(e) => onRawText(e.target.value)}
      />
    </section>
  );
}
