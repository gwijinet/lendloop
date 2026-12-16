"use client";
import { useState, useEffect } from "react";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { ConnectionWait } from "./connection";
import { Workspace } from "./workspace";
import { day as today } from "./dates";
import { api } from "../convex/_generated/api";
const board = api.board;
export function Member({
  userId,
  profile,
}: {
  userId: string;
  profile: React.ReactNode;
}) {
  const { isWebSocketConnected, hasInflightRequests } =
    useConvexConnectionState();
  const data = useQuery(board.dashboard, { refreshDay: useDay() });
  const save = useMutation(board.save),
    request = useMutation(board.request),
    remove = useMutation(board.remove),
    retryDelivery = useMutation(board.retryDelivery),
    trust = useMutation(board.trust),
    decide = useMutation(board.decide);

  if (!data || data.viewer !== userId)
    return <ConnectionWait message="Loading your board…" />;
  return (
    <Workspace
      data={data}
      actions={{ save, request, remove, trust, decide, retryDelivery }}
      controls={
        <div
          role="status"
          className="sync-state"
          data-online={isWebSocketConnected}
        >
          {isWebSocketConnected
            ? hasInflightRequests
              ? "Saving changes…"
              : "Live updates connected"
            : "Reconnecting… Check your changes before closing this page."}
        </div>
      }
      profile={profile}
    />
  );
}
// Convex subscriptions need a new query key at UTC midnight, even without writes.
// The server computes availability itself and never trusts the client's date.
export function useDay() {
  const [key, set] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => set(today()), 30000);
    return () => clearInterval(timer);
  }, []);
  return key;
}
