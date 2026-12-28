import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { ThemeToggle } from "@/components/theme-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { isLoggedIn } from "@/stores/auth";

import { AnswerInvitation } from "./answer-invitation";
import { useInvitation } from "./api";
import { AuthCard } from "./auth-card";
import { RegisterForm } from "./register-form";

/**
 * Joining by invitation link, with the account that's signed in or a new one. There is no open
 * sign-up: without an invite, this says so. The link is the only way to answer an invitation.
 */
export function RegisterPage({ invite }: { invite?: string }) {
  const invitation = useInvitation(invite);
  // Asks the server once whether this browser is signed in; the access token isn't kept on reload.
  const session = useQuery({
    queryKey: ["invitation", "signed-in"],
    queryFn: isLoggedIn,
    enabled: !!invite,
    retry: false,
    // Asked afresh each time: signing in and coming back here changes the answer.
    gcTime: 0,
  });

  return (
    <div className="relative flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <AuthCard
        title={invitation.data ? `Join ${invitation.data.realm_name}` : "Rent Tracker"}
        description={
          invitation.data &&
          `${invitation.data.invited_by ?? "Someone"} invited ${invitation.data.email} to share these books on Rent Tracker.`
        }
      >
        {!invite || invitation.isError ? (
          <p className="text-sm text-muted-foreground">
            This invitation link isn't valid. It may have expired, or been used or cancelled. Ask
            whoever invited you for a new one, or{" "}
            <Link to="/login" className="underline underline-offset-4">
              sign in
            </Link>
            .
          </p>
        ) : !invitation.data || session.isPending ? (
          <div className="grid gap-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : session.data ? (
          <AnswerInvitation
            invite={invite}
            realmName={invitation.data.realm_name}
            onSignedOut={() => void session.refetch()}
          />
        ) : (
          <div className="grid gap-4">
            <RegisterForm invite={invite} />
            <p className="text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link to="/login" search={{ invite }} className="underline underline-offset-4">
                Sign in to join
              </Link>
            </p>
          </div>
        )}
      </AuthCard>
    </div>
  );
}
