import { currentMode } from "./runtime";
import { ClerkProvider } from "@clerk/nextjs";
import { Preview } from "./demo";
import { Live } from "./board";
export const dynamic = "force-dynamic";
export default function Page() {
  const mode = currentMode();
  if (mode === "demo") return <Preview />;
  if (mode === "unavailable")
    return (
      <main>
        <p role="alert" className="loading">
          The live library is temporarily unavailable. Please try again later.
        </p>
      </main>
    );
  return (
    <ClerkProvider>
      <Live />
    </ClerkProvider>
  );
}
