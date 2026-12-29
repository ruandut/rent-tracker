import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { ChooseOption, Field, RecordOptions, SelectField } from "@/components/form";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAllPaymentMethods } from "@/features/payment-methods/api";
import { useRealm } from "@/stores/realm";

import { useReadStatement } from "./api";
import { ReviewScreen } from "./review-screen";

export function ImportPage() {
  // A statement read in one realm means nothing in another.
  const realm = useRealm((s) => s.realmId);
  return <ImportStatement key={realm} />;
}

function ImportStatement() {
  const [file, setFile] = useState<File | null>(null);
  const read = useReadStatement();
  const review = read.data;

  const choose = (picked: File, account?: string) => {
    setFile(picked);
    read.mutate({ file: picked, account });
  };

  if (review && review.payment_method !== null)
    return <ReviewScreen key={read.submittedAt} review={review} />;

  return (
    <Page description="Upload your bank's PDF statement and check its lines before they're added.">
      <div className="grid max-w-md gap-4">
        <Field label="Statement PDF" htmlFor="statement-file">
          <Input
            id="statement-file"
            type="file"
            accept="application/pdf,.pdf"
            disabled={read.isPending}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              // Emptied, so the same file can be picked again after a refusal.
              e.target.value = "";
              if (picked) choose(picked);
            }}
          />
        </Field>
        {read.isPending && <p className="text-sm text-muted-foreground">Reading…</p>}
        {read.error && <p className="text-sm text-destructive">{read.error.message}</p>}
        {review && file && (
          <PickAccount ending={review.account_ending} onPick={(id) => choose(file, id)} />
        )}
        <Button variant="outline" className="justify-self-start" asChild>
          <Link to="/transactions">Cancel</Link>
        </Button>
      </div>
    </Page>
  );
}

function PickAccount({ ending, onPick }: { ending: string; onPick: (id: string) => void }) {
  const methods = useAllPaymentMethods();
  return (
    <SelectField
      id="statement-account"
      label="Which account is this statement for?"
      hint={`${ending ? `Its number ends in ${ending}. ` : ""}Add the account number to the payment method and it's chosen for you next time.`}
      value=""
      onChange={onPick}
    >
      <ChooseOption />
      <RecordOptions rows={methods.data} />
    </SelectField>
  );
}
