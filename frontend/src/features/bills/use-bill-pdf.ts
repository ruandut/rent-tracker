import { useEffect, useRef, useState } from "react";

import { useReadBillPdf } from "./api";
import type { BillPdfDraft, BillPdfMeter } from "./types";

/** A PDF picked on the bills list, waiting for the new bill's editor to read it. */
let handedOff: File | null = null;
export const handOffPdf = (file: File) => {
  handedOff = file;
};

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/**
 * The bill's file, and what reading it found. Picking a PDF for a new bill reads it straight
 * away; on a logged bill, or for another kind of file, it's only kept with the bill.
 */
export function useBillPdf({
  template,
  isNew,
  onRead,
}: {
  /** The template to read it with; without one a PDF can't be read. */
  template?: number;
  isNew: boolean;
  onRead: (found: BillPdfDraft) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<{ file: string; found: BillPdfDraft } | null>(null);
  const read = useReadBillPdf(template, (found, pdf) => {
    onRead(found);
    setReport({ file: pdf.name, found });
  });
  const canRead = (picked: File | null) => !!picked && isPdf(picked) && template !== undefined;

  const choose = (picked: File | null) => {
    setFile(picked);
    if (!picked) setReport(null);
    else if (isNew && canRead(picked)) read.mutate(picked);
  };

  // A PDF chosen on the bills list. The ref keeps StrictMode's second run from reading it twice.
  const tookHandOff = useRef(false);
  useEffect(() => {
    if (tookHandOff.current) return;
    tookHandOff.current = true;
    const pdf = handedOff;
    handedOff = null;
    if (pdf) choose(pdf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first render's hand-off
  }, []);

  /** Its meters were linked. With a unit for each, reading again splits the bill between them. */
  const linkMeters = (meters: BillPdfMeter[]) => {
    setReport((now) => now && { ...now, found: { ...now.found, meters } });
    if (file && meters.every((meter) => meter.rental_unit !== null)) read.mutate(file);
  };

  return {
    file,
    choose,
    read: file && canRead(file) ? () => read.mutate(file) : undefined,
    reading: read.isPending,
    report,
    linkMeters,
    /** The file is saved with the bill now. What reading it found stays on screen. */
    saved: () => setFile(null),
    dismiss: () => setReport(null),
  };
}
