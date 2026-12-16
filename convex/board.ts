import {
  query,
  mutation,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import { fields } from "./schema";
export const categories = [
  "Power tools",
  "Hand tools",
  "Garden",
  "Kitchen",
  "Camping",
  "Other",
];
const reject = (message: string): never => {
  throw new ConvexError(message);
};
const today = () => new Date().toISOString().slice(0, 10);
const valid = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  !isNaN(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;
async function actor(ctx: QueryCtx) {
  const id =
    (await ctx.auth.getUserIdentity())?.subject ?? reject("Sign in first");
  return {
    id,
    admin: !!process.env.ADMIN_SUBJECTS?.split(",")
      .map((s) => s.trim())
      .includes(id),
  };
}
// One rolling-start window per member and operation. Mutation rollback also
// rolls back the counter. Never throttle returns or cancellations.
async function budget(
  ctx: MutationCtx,
  actor: string,
  action: "listing" | "request",
) {
  const now = Date.now();
  const slot = await ctx.db
    .query("budgets")
    .withIndex("actorAction", (q) => q.eq("actor", actor).eq("action", action))
    .unique();
  if (!slot)
    return ctx.db.insert("budgets", { actor, action, since: now, count: 1 });
  if (now - slot.since >= 60000)
    return ctx.db.patch(slot._id, { since: now, count: 1 });
  if (slot.count >= (action === "listing" ? 10 : 15))
    reject("Too many changes. Try again in a minute.");
  await ctx.db.patch(slot._id, { count: slot.count + 1 });
}
async function openTool(ctx: QueryCtx, id: Id<"tools">) {
  const t = (await ctx.db.get(id)) ?? reject("Unknown tool");
  if (t.removed) reject("Listing removed");
  return t;
}
function forTool(
  ctx: QueryCtx,
  id: Id<"tools">,
  status: "approved" | "pending",
) {
  return ctx.db
    .query("loans")
    .withIndex("tool", (q) => q.eq("tool", id).eq("status", status))
    .collect();
}
function overlaps(
  a: { start: string; end: string },
  b: { start: string; end: string },
) {
  return a.start <= b.end && b.start <= a.end;
}
async function catalog(ctx: QueryCtx) {
  const tools = await ctx.db
    .query("tools")
    .withIndex("visible", (q) => q.eq("removed", false))
    .order("desc")
    .collect();
  return Promise.all(
    tools.map(async (t) => {
      const approved = await forTool(ctx, t._id, "approved");
      return {
        ...t,
        available: !approved.some((l) => l.start <= today()),
        reserved: approved.map(({ start, end }) => ({ start, end })),
      };
    }),
  );
}
// Public projection deliberately excludes even document IDs and free-form descriptions.
export const publicTools = query({
  args: { refreshDay: v.optional(v.string()) },
  handler: async (ctx) =>
    (await catalog(ctx))
      .filter((t) => t.available)
      .map(({ name, category }) => ({ name, category })),
});
export const dashboard = query({
  args: { refreshDay: v.optional(v.string()) },
  handler: async (ctx) => {
    const { id, admin } = await actor(ctx);
    const tools = (await catalog(ctx)).map(
      ({ owner, removed, _creationTime, ...t }) => ({
        ...t,
        mine: owner === id,
      }),
    );
    const loans = admin
      ? await ctx.db.query("loans").collect()
      : [
          ...(await ctx.db
            .query("loans")
            .withIndex("owner", (q) => q.eq("owner", id))
            .collect()),
          ...(await ctx.db
            .query("loans")
            .withIndex("borrower", (q) => q.eq("borrower", id))
            .collect()),
        ];
    return {
      automation: admin
        ? {
            keyConfigured: (process.env.LOOP_SECRET?.length ?? 0) >= 32,
            webhookConfigured: !!process.env.N8N_NOTIFY_URL,
          }
        : undefined,
      viewer: id,
      admin,
      tools,
      loans: await Promise.all(
        loans
          .sort((a, b) => b._creationTime - a._creationTime)
          .map(async (l) => {
            const activity = await ctx.db
              .query("events")
              .withIndex("loan", (q) => q.eq("loan", l._id))
              .collect();
            return {
              id: l._id,
              name: l.name,
              start: l.start,
              end: l.end,
              status: l.status,
              incoming: l.owner === id,
              outgoing: l.borrower === id,
              activity: activity
                .sort((a, b) => b._creationTime - a._creationTime)
                .filter(
                  (event, index) =>
                    index < 3 || (admin && event.state !== "sent"),
                )
                .map((e) => ({
                  retryId: admin && e.state === "failed" ? e._id : undefined,
                  kind: e.kind,
                  state: e.state,
                  at: e.sentAt ?? e._creationTime,
                  toMe: e.recipient === id,
                })),
            };
          }),
      ),
    };
  },
});
export const save = mutation({
  args: { ...fields, id: v.optional(v.id("tools")) },
  handler: async (ctx, a) => {
    const { id } = await actor(ctx);
    const data = {
      name: a.name.trim(),
      category: a.category,
      condition: a.condition,
      description: a.description.trim(),
    };
    if (
      !data.name ||
      data.name.length > 60 ||
      !categories.includes(a.category) ||
      !["Like new", "Good", "Well used"].includes(a.condition) ||
      !data.description ||
      data.description.length > 240
    )
      reject("Check the listing fields");
    await budget(ctx, id, "listing");
    if (a.id) {
      const t = await openTool(ctx, a.id);
      if (t.owner !== id) reject("Only the owner can edit");
      await ctx.db.patch(a.id, data);
      return a.id;
    }
    const existing = await ctx.db
      .query("tools")
      .withIndex("owner", (q) => q.eq("owner", id))
      .first();
    return ctx.db.insert("tools", {
      ...data,
      owner: id,
      removed: false,
      trusted: existing?.trusted ?? false,
    });
  },
});
export const trust = mutation({
  args: { tool: v.id("tools"), value: v.boolean() },
  handler: async (ctx, a) => {
    const { id, admin } = await actor(ctx);
    if (!admin) reject("Admin only");
    const t = await openTool(ctx, a.tool);
    if (t.trusted === a.value) return;
    await ctx.db.insert("moderation", {
      actor: id,
      action: a.value ? "trust" : "untrust",
      target: a.tool,
    });
    for (const listing of await ctx.db
      .query("tools")
      .withIndex("owner", (q) => q.eq("owner", t.owner))
      .collect())
      await ctx.db.patch(listing._id, { trusted: a.value });
  },
});
async function notify(
  ctx: MutationCtx,
  loan: Id<"loans">,
  recipient: string,
  kind: string,
) {
  const event = await ctx.db.insert("events", {
    loan,
    recipient,
    kind,
    state: "queued",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.delivery.send, { event });
}
export const request = mutation({
  args: { tool: v.id("tools"), start: v.string(), end: v.string() },
  handler: async (ctx, a) => {
    const { id } = await actor(ctx),
      t = await openTool(ctx, a.tool);
    if (t.owner === id) reject("Choose a different tool");
    if (
      !valid(a.start) ||
      !valid(a.end) ||
      a.start < today() ||
      a.end < a.start
    )
      reject("Choose valid dates from today onward");
    if (
      (await forTool(ctx, a.tool, "approved")).some(
        (l) => overlaps(l, a) || l.end < today(),
      )
    )
      reject("That tool is booked or overdue");
    if (
      (await forTool(ctx, a.tool, "pending")).some(
        (l) => l.borrower === id && overlaps(l, a),
      )
    )
      reject("You already requested these dates");
    await budget(ctx, id, "request");
    const loan = await ctx.db.insert("loans", {
      ...a,
      owner: t.owner,
      name: t.name,
      borrower: id,
      status: "pending",
    });
    await notify(ctx, loan, t.owner, "pending");
    return loan;
  },
});
async function change(
  ctx: MutationCtx,
  l: Doc<"loans">,
  status: Doc<"loans">["status"],
) {
  await ctx.db.patch(l._id, { status });
  await notify(
    ctx,
    l._id,
    status === "cancelled" ? l.owner : l.borrower,
    status,
  );
}
export const decide = mutation({
  args: {
    loan: v.id("loans"),
    next: v.union(
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
      v.literal("cancelled"),
    ),
  },
  handler: async (ctx, { loan, next }) => {
    const { id } = await actor(ctx),
      l = (await ctx.db.get(loan)) ?? reject("Unknown request");
    if ((next === "cancelled" ? l.borrower : l.owner) !== id)
      reject("Not your action");
    if (l.status !== (next === "returned" ? "approved" : "pending"))
      reject("Request already changed");
    if (next === "approved") {
      await openTool(ctx, l.tool);
      if (l.start < today()) reject("Start date has passed");
      // Read and approve in one serializable mutation, including the competing range.
      if (
        (await forTool(ctx, l.tool, "approved")).some(
          (b) => overlaps(b, l) || b.end < today(),
        )
      )
        reject("Booking conflict");
      for (const rival of await forTool(ctx, l.tool, "pending"))
        if (rival._id !== loan && overlaps(l, rival))
          await change(ctx, rival, "declined");
    }
    await change(ctx, l, next);
  },
});
export const remove = mutation({
  args: { tool: v.id("tools") },
  handler: async (ctx, { tool }) => {
    const { id, admin } = await actor(ctx),
      t = await openTool(ctx, tool);
    if (!admin && t.owner !== id) reject("Only the owner or admin can remove");
    if (admin)
      await ctx.db.insert("moderation", {
        actor: id,
        action: "remove",
        target: tool,
      });
    await ctx.db.patch(tool, { removed: true });
    for (const l of await forTool(ctx, tool, "pending"))
      await change(ctx, l, "declined");
    // Approved loans survive moderation so their owner can still record return.
  },
});

// Retry the original inbox event so duplicate clicks cannot create extra deliveries.
export const retryDelivery = mutation({
  args: { event: v.id("events") },
  handler: async (ctx, { event }) => {
    const { id, admin } = await actor(ctx);
    if (!admin) reject("Admin only");
    const row = await ctx.db.get(event);
    if (row?.state !== "failed") reject("Delivery is no longer failed");
    await ctx.db.insert("moderation", {
      actor: id,
      action: "retry",
      target: event,
    });
    await ctx.db.patch(event, { state: "queued", attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.delivery.send, { event });
  },
});
