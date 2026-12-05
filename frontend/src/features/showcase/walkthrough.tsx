import { ChevronLeft, ChevronRight, CodeXml } from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import billDark from "./screens/bill-dark.webp";
import billLight from "./screens/bill-light.webp";
import billsDark from "./screens/bills-dark.webp";
import billsLight from "./screens/bills-light.webp";
import dashboardDark from "./screens/dashboard-dark.webp";
import dashboardLight from "./screens/dashboard-light.webp";
import invoicePdfDark from "./screens/invoice-pdf-dark.webp";
import invoicePdfLight from "./screens/invoice-pdf-light.webp";
import invoiceTemplateDark from "./screens/invoice-template-edit-dark.webp";
import invoiceTemplateLight from "./screens/invoice-template-edit-light.webp";
import invoicesDark from "./screens/invoices-dark.webp";
import invoicesLight from "./screens/invoices-light.webp";
import transactionsDark from "./screens/transactions-dark.webp";
import transactionsLight from "./screens/transactions-light.webp";
import utilitiesDark from "./screens/utilities-dark.webp";
import utilitiesLight from "./screens/utilities-light.webp";

const SOURCE_URL = "https://github.com/ruandut/rent-tracker";
const INTERVAL_MS = 6000;

/** Screens from a realm of made-up data, so visitors who can't sign in still see the app. */
const SLIDES = [
  {
    page: "Dashboard",
    title: "Where the money is",
    body: "Balances across every account, money in against money out each month, and spending by tag, for any date range or unit.",
    dark: dashboardDark,
    light: dashboardLight,
  },
  {
    page: "Expense tracking",
    title: "Every rand, in and out",
    body: "Income, expenses and transfers between accounts, tagged and tied to a unit or a person, and searchable.",
    dark: transactionsDark,
    light: transactionsLight,
  },
  {
    page: "Municipal bills",
    title: "Municipal bills, month by month",
    body: "Each bill broken down by service, with what was billed and how much water and electricity was used.",
    dark: billsDark,
    light: billsLight,
  },
  {
    page: "Edit bill",
    title: "One bill, split between units",
    body: "Upload the bill's PDF to fill the form in. Each unit gets its share, the owner keeps the rates, and the lines are checked against the bill's total.",
    dark: billDark,
    light: billLight,
  },
  {
    page: "Invoices",
    title: "Invoices that make themselves",
    body: "Rent is invoiced on the day you choose each month, with the municipal charges added or on their own, and emailed to the tenant. Every bill's shares are invoiced too, and you see what's paid, unpaid and overdue.",
    dark: invoicesDark,
    light: invoicesLight,
  },
  {
    page: "Invoice templates",
    title: "Who it's from, and where to pay",
    body: "Templates hold the sender, bank details and a note for the units they cover, with a default for the rest. Bank details can be filled from a saved account.",
    dark: invoiceTemplateDark,
    light: invoiceTemplateLight,
  },
  {
    page: "Invoice PDF",
    title: "A PDF the tenant can pay from",
    body: "Every invoice downloads as a PDF made out to the tenant: each charge with its meter and usage, VAT, the total due, and how to pay.",
    dark: invoicePdfDark,
    light: invoicePdfLight,
  },
  {
    page: "Water & electricity",
    title: "Usage you can see",
    body: "Water and electricity per unit per month, from the municipal bill or your own meter readings.",
    dark: utilitiesDark,
    light: utilitiesLight,
  },
];

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Walkthrough({ className }: { className?: string }) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const [index, setIndex] = useState(0);
  // Only load a screen once it's shown or next, so the sign-in page stays light.
  const [loaded, setLoaded] = useState(() => new Set([0, 1]));
  const [paused, setPaused] = useState(false);
  const [autoplay] = useState(() => !prefersReducedMotion());
  const touchStart = useRef<number | null>(null);

  const go = useCallback((next: number) => {
    const target = (next + SLIDES.length) % SLIDES.length;
    setIndex(target);
    setLoaded((seen) => new Set(seen).add(target).add((target + 1) % SLIDES.length));
  }, []);

  useEffect(() => {
    if (!autoplay || paused) return;
    const timer = window.setTimeout(() => go(index + 1), INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, paused, index, go]);

  const slide = SLIDES[index];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="A look inside Rent Tracker"
      className={cn("flex min-w-0 flex-col gap-6", className)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(index - 1);
        if (e.key === "ArrowRight") go(index + 1);
      }}
    >
      <div className="space-y-2">
        <p className="text-xs font-medium tracking-wider text-emerald-700 uppercase dark:text-emerald-400">
          A look inside
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Rental money, bills and utilities in one place
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">
          A multi-tenant Django and React app for running rental properties. Sign-in is private, so
          here's what's behind it.
        </p>
      </div>

      <div
        className="relative overflow-hidden rounded-xl border bg-background shadow-2xl ring-1 shadow-emerald-950/10 ring-black/5 dark:shadow-black/50 dark:ring-white/5"
        onTouchStart={(e) => (touchStart.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchStart.current === null) return;
          const moved = e.changedTouches[0].clientX - touchStart.current;
          if (Math.abs(moved) > 40) go(index + (moved < 0 ? 1 : -1));
          touchStart.current = null;
        }}
      >
        <div className="flex items-center gap-2 border-b bg-muted/60 px-3 py-2">
          <span className="flex gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-red-400/80" />
            <span className="size-2.5 rounded-full bg-amber-400/80" />
            <span className="size-2.5 rounded-full bg-emerald-400/80" />
          </span>
          <span className="mx-auto min-w-0 truncate rounded-md bg-background/80 px-3 py-0.5 text-xs text-muted-foreground">
            Rent Tracker · {slide.page}
          </span>
          <span className="w-10" aria-hidden />
        </div>
        <div className="relative aspect-[16/10] bg-muted">
          {SLIDES.map((item, i) =>
            loaded.has(i) ? (
              <img
                key={item.page}
                src={item[theme]}
                alt={`${item.page} screen`}
                aria-hidden={i !== index}
                decoding="async"
                className={cn(
                  "absolute inset-0 size-full object-cover object-top-left transition-all duration-700 ease-out motion-reduce:transition-none",
                  i === index ? "scale-100 opacity-100" : "scale-[1.02] opacity-0",
                )}
              />
            ) : null,
          )}
        </div>
      </div>

      <div className="flex items-start gap-4">
        <div className="min-h-24 min-w-0 flex-1" aria-live="polite">
          <h3 className="font-semibold">{slide.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{slide.body}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous screen"
            onClick={() => go(index - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next screen"
            onClick={() => go(index + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex gap-1.5" role="tablist" aria-label="Screens">
          {SLIDES.map((item, i) => (
            <button
              key={item.page}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={item.page}
              title={item.page}
              onClick={() => go(i)}
              className={cn(
                "relative h-1.5 overflow-hidden rounded-full bg-foreground/15 transition-all duration-300",
                i === index ? "w-10" : "w-4 hover:bg-foreground/30",
              )}
            >
              {i === index && (
                <span
                  key={`${index}-${paused}`}
                  className={cn(
                    "absolute inset-y-0 left-0 rounded-full bg-emerald-600 dark:bg-emerald-500",
                    autoplay && !paused
                      ? "animate-[walkthrough-progress_linear_forwards]"
                      : "w-full",
                  )}
                  style={
                    autoplay && !paused ? { animationDuration: `${INTERVAL_MS}ms` } : undefined
                  }
                />
              )}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>Demo data, made up for these screens.</span>
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
          >
            <CodeXml className="size-3.5" /> Source code
          </a>
        </p>
      </div>
    </section>
  );
}
