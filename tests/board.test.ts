// @vitest-environment edge-runtime
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { sign, verify } from "../convex/sign";
const board = api.board;
const listing = {
  name: "Spade",
  category: "Garden",
  condition: "Good",
  description: "Short handle",
};
const dates = { start: "2030-02-12", end: "2030-02-13" };
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-02-10T10:00:00Z"));
  vi.stubEnv("ADMIN_SUBJECTS", "admin");
  vi.stubEnv("LOOP_SECRET", crypto.randomUUID());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function setup() {
  const t = convexTest(schema, import.meta.glob("../convex/**/*.ts"));
  const [a, b, c, admin] = ["owner", "borrower", "other", "admin"].map(
    (subject) => t.withIdentity({ subject }),
  );
  const tool = await a.mutation(board.save, listing);
  const request = { tool, ...dates };
  return { t, a, b, c, admin, tool, request };
}
it("projects exactly the public fields and blocks anonymous access", async () => {
  const { t, request } = await setup();
  expect(await t.query(board.publicTools, {})).toEqual([
    { name: "Spade", category: "Garden" },
  ]);
  await expect(t.query(board.dashboard, {})).rejects.toThrow();
  await expect(t.mutation(board.request, request)).rejects.toThrow();
});
it("enforces moderation and owner-only edits", async () => {
  const { a, b, admin, tool } = await setup();
  for (const user of [b, admin])
    await expect(
      user.mutation(board.save, { ...listing, id: tool }),
    ).rejects.toThrow();
  await expect(b.mutation(board.remove, { tool })).rejects.toThrow();
  await expect(
    a.mutation(board.trust, { tool, value: true }),
  ).rejects.toThrow();
  await admin.mutation(board.trust, { tool, value: true });
  await a.mutation(board.save, { ...listing, name: "Hoe" });
  expect(
    (await b.query(board.dashboard, {})).tools.every((t) => t.trusted),
  ).toBe(true);
  await admin.mutation(board.remove, { tool });
  expect((await b.query(board.dashboard, {})).tools).toHaveLength(1);
});
it("rejects invalid, past, reversed, duplicate and self requests", async () => {
  const { a, b, request } = await setup();
  await expect(a.mutation(board.request, request)).rejects.toThrow();
  for (const start of ["2030-02-31", "2029-01-01", "2030-02-14"])
    await expect(
      b.mutation(board.request, { ...request, start }),
    ).rejects.toThrow();
  await b.mutation(board.request, request);
  await expect(b.mutation(board.request, request)).rejects.toThrow();
});
it("isolates loan views and protects transitions", async () => {
  const { a, b, c, admin, request } = await setup();
  const loan = await b.mutation(board.request, request);
  expect((await c.query(board.dashboard, {})).loans).toHaveLength(0);
  expect((await admin.query(board.dashboard, {})).loans).toHaveLength(1);
  for (const u of [b, c, admin])
    await expect(
      u.mutation(board.decide, { loan, next: "approved" }),
    ).rejects.toThrow();
  await expect(
    a.mutation(board.decide, { loan, next: "returned" }),
  ).rejects.toThrow();
  await b.mutation(board.decide, { loan, next: "cancelled" });
  await expect(
    a.mutation(board.decide, { loan, next: "approved" }),
  ).rejects.toThrow();
});
it("allows only one approval with touching inclusive dates", async () => {
  const { a, b, c, request } = await setup();
  const first = await b.mutation(board.request, request);
  const second = await c.mutation(board.request, {
    ...request,
    start: dates.end,
  });
  const results = await Promise.allSettled(
    [first, second].map((loan) =>
      a.mutation(board.decide, { loan, next: "approved" }),
    ),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    (await a.query(board.dashboard, {})).loans.map((l) => l.status).sort(),
  ).toEqual(["approved", "declined"]);
});
it("keeps approved returns possible after removal, rejects stale reminders", async () => {
  const { t, a, b, admin, tool, request } = await setup();
  const loan = await b.mutation(board.request, request);
  await a.mutation(board.decide, { loan, next: "approved" });
  vi.setSystemTime(new Date("2030-02-14T00:01:00Z"));
  expect(await t.query(board.publicTools, {})).toEqual([]);
  const [item] = await t.query(internal.delivery.due, {});
  await admin.mutation(board.remove, { tool });
  for (let i = 0; i < 2; i++) await t.mutation(internal.delivery.deliver, item);
  await a.mutation(board.decide, { loan, next: "returned" });
  vi.setSystemTime(new Date("2030-02-15T00:01:00Z"));
  await t.mutation(internal.delivery.deliver, { loan, date: "2030-02-15" });
  expect(
    (await b.query(board.dashboard, {})).loans[0].activity.filter((e) =>
      e.kind.startsWith("Reminder"),
    ),
  ).toHaveLength(1);
  expect(await t.query(internal.delivery.due, {})).toEqual([]);
});
it("authenticates HTTP calls and deduplicates delivery", async () => {
  const { t, b, request } = await setup();
  await b.mutation(board.request, request);
  const event = await t.run(
    async (ctx) => (await ctx.db.query("events").first())!._id,
  );
  const payload = await sign("deliver", { event });
  const post = (body: unknown) =>
    t.fetch("/automation/deliver", {
      method: "POST",
      body: JSON.stringify(body),
    });
  expect((await post({ ...payload, payload: "{}" })).status).toBe(401);
  for (let i = 0; i < 2; i++) expect((await post(payload)).status).toBe(200);
  expect((await t.query(internal.delivery.lookup, { event }))?.state).toBe(
    "sent",
  );
  expect((await b.query(board.dashboard, {})).loans[0].activity).toHaveLength(
    1,
  );
  await expect(verify("notify", payload)).rejects.toThrow();
  vi.setSystemTime(Date.now() + 301000);
  await expect(verify("deliver", payload)).rejects.toThrow();
});
it("surfaces a failed delivery after the retry budget is exhausted", async () => {
  const { t, b, request } = await setup();
  await b.mutation(board.request, request);
  const event = await t.run(
    async (ctx) => (await ctx.db.query("events").first())!._id,
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    for (let i = 0; i < 5; i++)
      await t.mutation(internal.delivery.failed, { event });
    expect(
      (await b.query(board.dashboard, {})).loans[0].activity[0].state,
    ).toBe("failed");
    expect(log).toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
it("allows distinct future ranges and prevents rebooking an overdue tool", async () => {
  const { t, a, b, c, request } = await setup();
  const loan = await b.mutation(board.request, request);
  await a.mutation(board.decide, { loan, next: "approved" });
  expect(await t.query(board.publicTools, {})).toHaveLength(1);
  await c.mutation(board.request, {
    ...request,
    start: "2030-02-14",
    end: "2030-02-15",
  });
  vi.setSystemTime(new Date("2030-02-14T10:00:00Z"));
  await expect(
    b.mutation(board.request, {
      ...request,
      start: "2030-02-17",
      end: "2030-02-18",
    }),
  ).rejects.toThrow();
});
it("allows one admin retry per failed event, preserving the original receipt", async () => {
  const { t, a, b, admin, request } = await setup();
  await b.mutation(board.request, request);
  const event = await t.run(async (ctx) => {
    const e = await ctx.db.query("events").unique();
    await ctx.db.patch(e!._id, { state: "failed", attempts: 5 });
    return e!._id;
  });
  expect(
    (await a.query(board.dashboard, {})).loans[0].activity[0].retryId,
  ).toBeUndefined();
  expect(
    (await admin.query(board.dashboard, {})).loans[0].activity[0].retryId,
  ).toBe(event);
  await expect(a.mutation(board.retryDelivery, { event })).rejects.toThrow(
    "Admin only",
  );
  await admin.mutation(board.retryDelivery, { event });
  await expect(admin.mutation(board.retryDelivery, { event })).rejects.toThrow(
    "no longer failed",
  );
  await t.mutation(internal.delivery.deliver, { event });
  await t.mutation(internal.delivery.deliver, { event });
  expect(await t.run((ctx) => ctx.db.query("events").unique())).toMatchObject({
    _id: event,
    state: "sent",
  });
});
it("shows configuration flags only to admins and retains older failed deliveries", async () => {
  const { t, b, admin, request } = await setup();
  vi.stubEnv("N8N_NOTIFY_URL", "https://example.test/webhook/lendloop-events");
  const loan = await b.mutation(board.request, request);
  await t.run(async (ctx) => {
    const e = await ctx.db.query("events").unique();
    await ctx.db.patch(e!._id, { state: "failed" });
    for (let i = 0; i < 4; i++)
      await ctx.db.insert("events", {
        loan,
        kind: "Reminder " + i,
        recipient: "borrower",
        state: "sent",
        attempts: 1,
      });
  });
  const member = await b.query(board.dashboard, {});
  expect(member.automation).toBeUndefined();
  expect(member.loans[0].activity).toHaveLength(3);
  const result = await admin.query(board.dashboard, {});
  expect(result.automation).toEqual({
    keyConfigured: true,
    webhookConfigured: true,
  });
  expect(result.loans[0].activity.some((e) => e.retryId)).toBe(true);
  expect(JSON.stringify(result)).not.toContain(process.env.LOOP_SECRET);
});
it("limits listing writes per member and resets after one minute", async () => {
  const { a, b } = await setup();
  for (let i = 1; i < 10; i++) await a.mutation(board.save, listing);
  await expect(a.mutation(board.save, listing)).rejects.toThrow("Too many");
  await b.mutation(board.save, listing);
  vi.setSystemTime(Date.now() + 60000);
  await a.mutation(board.save, listing);
});
it("bounds request bursts without blocking cancellations or other borrowers", async () => {
  const { b, c, request } = await setup();
  for (let i = 0; i < 15; i++) {
    const loan = await b.mutation(board.request, request);
    await b.mutation(board.decide, { loan, next: "cancelled" });
  }
  await expect(b.mutation(board.request, request)).rejects.toThrow("Too many");
  await c.mutation(board.request, request);
});
it("records only successful moderation changes and keeps audit data private", async () => {
  const { admin, t, tool, b } = await setup();
  await expect(
    b.mutation(board.trust, { tool, value: true }),
  ).rejects.toThrow();
  for (const value of [true, true, false])
    await admin.mutation(board.trust, { tool, value });
  await admin.mutation(board.remove, { tool });
  const rows = await t.run((ctx) => ctx.db.query("moderation").collect());
  expect(rows.map((r) => r.action)).toEqual(["trust", "untrust", "remove"]);
  expect(rows.every((r) => r.actor === "admin" && r.target === tool)).toBe(
    true,
  );
  expect(JSON.stringify(await b.query(board.dashboard, {}))).not.toContain(
    rows[0]._id,
  );
});
it("restores the public catalog after a return and never publishes private fields", async () => {
  const { a, b, tool, t } = await setup();
  const dates = { tool, start: "2030-02-10", end: "2030-02-10" };
  const loan = await b.mutation(board.request, dates);
  await a.mutation(board.decide, { loan, next: "approved" });
  expect(await t.query(board.publicTools, {})).toEqual([]);
  await expect(
    b.mutation(board.decide, { loan, next: "returned" }),
  ).rejects.toThrow();
  await a.mutation(board.decide, { loan, next: "returned" });
  expect(await t.query(board.publicTools, {})).toEqual([
    { name: "Spade", category: "Garden" },
  ]);
});
it("addresses declines to borrowers and cancellations to lenders, once per transition", async () => {
  const { a, b, t, request } = await setup();
  const one = await b.mutation(board.request, request);
  await a.mutation(board.decide, { loan: one, next: "declined" });
  const two = await b.mutation(board.request, request);
  await b.mutation(board.decide, { loan: two, next: "cancelled" });
  const rows = await t.run((ctx) => ctx.db.query("events").collect());
  expect(rows.map(({ kind, recipient }) => [kind, recipient])).toEqual([
    ["pending", "owner"],
    ["declined", "borrower"],
    ["pending", "owner"],
    ["cancelled", "owner"],
  ]);
});
