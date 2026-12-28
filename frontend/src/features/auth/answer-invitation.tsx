import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { useMe } from "@/features/realms/api";
import { logout } from "@/stores/auth";

import { useAnswerInvitation } from "./api";

/** Someone signed in joins with that account, whatever address the invitation was sent to. */
export function AnswerInvitation({
  invite,
  realmName,
  onSignedOut,
}: {
  invite: string;
  realmName: string;
  onSignedOut: () => void;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const answer = useAnswerInvitation(invite);
  const reply = (choice: "accept" | "reject") =>
    answer.mutate(choice, { onSuccess: () => void navigate({ to: "/" }) });
  const switchAccount = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["me"] });
      onSignedOut();
    },
  });
  const busy = answer.isPending || switchAccount.isPending;

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        You're signed in as{" "}
        <span className="font-medium text-foreground">{me.data?.username ?? "…"}</span>. Accepting
        adds {realmName} to this account.
      </p>
      {answer.error && <p className="text-sm text-destructive">{answer.error.message}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={busy} onClick={() => reply("reject")}>
          Decline
        </Button>
        <Button disabled={busy} onClick={() => reply("accept")}>
          Accept
        </Button>
      </div>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => switchAccount.mutate()}>
        Use another account
      </Button>
    </div>
  );
}
