"use client";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { useAuth, SignInButton, UserButton } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient, useConvexAuth, useQuery } from "convex/react";
import { ConnectionWait } from "./connection";
import { Guest } from "./workspace";
import { Member, useDay } from "./member";
import { api } from "../convex/_generated/api";
const board = api.board;
export function Live() {
  const [client] = useState(
    () => new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!),
  );
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <Connected />
    </ConvexProviderWithClerk>
  );
}
export function Connected() {
  const refreshDay = useDay();
  const { isLoading, isAuthenticated } = useConvexAuth(),
    { isSignedIn, isLoaded, userId, sessionId } = useAuth();
  const listed = useQuery(
    board.publicTools,
    isAuthenticated ? "skip" : { refreshDay },
  );
  if (!isLoaded || isLoading)
    return <ConnectionWait message="Opening your library…" />;
  if (isAuthenticated && isSignedIn && userId)
    return <Member profile={<UserButton />} key={sessionId} userId={userId} />;
  if (isSignedIn)
    return (
      <main className="connection">
        <div role="alert">
          <h2>We couldn’t open your library</h2>
          <p>
            Your sign-in succeeded, but your membership could not be verified.
            Retry or switch accounts.
          </p>
        </div>
        <div className="actions">
          <button onClick={() => location.reload()}>Retry connection</button>
          <UserButton />
        </div>
      </main>
    );
  return (
    <Guest
      tools={listed}
      action={
        <SignInButton mode="modal">
          <button>
            Sign in to lend or borrow <ArrowUpRight size={18} />
          </button>
        </SignInButton>
      }
    />
  );
}
