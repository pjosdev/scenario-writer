import type { ReactNode } from "react";

import { SignInPage } from "./sign-in-page.tsx";
import { useCurrentUser } from "./use-current-user.ts";

/** Shows the sign-in screen until someone is signed in, then the app. */
export function AuthGate({ children }: { children: ReactNode }) {
  const currentUserQuery = useCurrentUser();

  if (currentUserQuery.isPending) {
    return <div className="h-dvh bg-background" />;
  }
  if (currentUserQuery.isError) {
    return <CantReachServer onRetry={() => void currentUserQuery.refetch()} />;
  }
  const isSignedIn = currentUserQuery.data !== null;
  if (!isSignedIn) {
    return <SignInPage />;
  }
  return children;
}

function CantReachServer({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      <p className="text-sm font-medium text-foreground">Can't reach the server.</p>
      <button
        type="button"
        className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        onClick={onRetry}
      >
        Try again
      </button>
    </div>
  );
}
