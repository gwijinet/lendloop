import { currentMode } from "../../runtime";
export const dynamic = "force-dynamic";
export async function GET() {
  let ready = false;
  if (currentMode() === "live") {
    try {
      const result = await fetch(
        process.env.NEXT_PUBLIC_CONVEX_URL + "/api/query",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
          body: JSON.stringify({
            path: "readiness:ready",
            args: {},
            format: "json",
          }),
        },
      );
      if (result.ok) {
        const response = await result.json();
        ready = response.status === "success" && response.value === true;
      }
    } catch {
      /* Keep provider and environment details private. */
    }
  }
  return Response.json(
    { ready },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
