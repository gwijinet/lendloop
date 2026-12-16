import { it, expect, vi, afterEach } from "vitest";
import crypto from "node:crypto";
import notifications from "../automation/notifications.json";
import overdue from "../automation/overdue.json";
import { sign, verify } from "../convex/sign";
// Execute only the checked-in code nodes with an n8n-shaped input facade.
function run(source: string | undefined, json: unknown) {
  if (!source) throw Error("Code node missing");
  const fn = new Function("require", "$env", "$input", source);
  return fn(
    (name: string) => {
      if (name !== "crypto") throw Error("Unexpected module");
      return crypto;
    },
    { LOOP_SECRET: process.env.LOOP_SECRET },
    { first: () => ({ json }) },
  );
}
afterEach(() => vi.unstubAllEnvs());
it("Convex → exported webhook verifier → signed status callback", async () => {
  vi.stubEnv("LOOP_SECRET", crypto.randomUUID());
  const body = await sign("notify", { event: "opaque-id" });
  const code = notifications.nodes[1].parameters.jsCode;
  expect(() => run(code, { body: { ...body, payload: "{}" } })).toThrow();
  const [receipt] = run(code, { body });
  expect(await verify("deliver", receipt.json)).toEqual({ event: "opaque-id" });
});
it("scheduled workflow validates the batch and signs one reminder per loan", async () => {
  vi.stubEnv("LOOP_SECRET", crypto.randomUUID());
  const [query] = run(overdue.nodes[1].parameters.jsCode, {});
  expect(await verify("due", query.json)).toEqual({});
  const loans = ["one", "two"].map((loan) => ({ loan, date: "2030-02-14" }));
  const code = overdue.nodes[3].parameters.jsCode;
  const items = run(code, await sign("batch", loans));
  expect(items).toHaveLength(2);
  for (let i = 0; i < 2; i++)
    expect(await verify("remind", items[i].json)).toEqual(loans[i]);
  expect(run(code, await sign("batch", []))).toEqual([]);
});
it("keeps production schedule daily at 06:00 UTC with bounded retries for each HTTP node", () => {
  expect(overdue.settings.timezone).toBe("UTC");
  expect(overdue.nodes[0].parameters.rule?.interval).toEqual([
    { field: "days", daysInterval: 1, triggerAtHour: 6, triggerAtMinute: 0 },
  ]);
  const nodes = [...overdue.nodes, ...notifications.nodes].filter(
    (n) => n.type === "n8n-nodes-base.httpRequest",
  );
  expect(nodes).toHaveLength(3);
  for (const n of nodes)
    expect(n).toMatchObject({
      retryOnFail: true,
      maxTries: 3,
      parameters: { options: { timeout: 10000 } },
    });
});
