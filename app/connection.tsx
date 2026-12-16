"use client";
import { useEffect, useState } from "react";
export function ConnectionWait({ message }: { message: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(timeout);
  }, []);
  return (
    <main className="connection">
      <p role="status">{message}</p>
      {slow && (
        <>
          <p>
            Connecting is taking longer than expected. Check your network and
            try again.
          </p>
          <button onClick={() => location.reload()}>Retry connection</button>
        </>
      )}
    </main>
  );
}
