import {
  internalMutation,
  internalQuery,
  internalAction,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { sign } from "./sign";
const day = () => new Date().toISOString().slice(0, 10);
const event = v.id("events");
export const lookup = internalQuery({
  args: { event },
  handler: (ctx, a) => ctx.db.get(a.event),
});
export const failed = internalMutation({
  args: { event },
  handler: async (ctx, a) => {
    const e = await ctx.db.get(a.event);
    if (!e || e.state !== "queued") return;
    const attempts = e.attempts + 1;
    const exhausted = attempts >= 5;
    await ctx.db.patch(e._id, {
      attempts,
      state: exhausted ? "failed" : "queued",
    });
    if (!exhausted)
      await ctx.scheduler.runAfter(
        10000 * 3 ** (attempts - 1),
        internal.delivery.send,
        a,
      );
    else console.error("Notification retries exhausted", e._id);
  },
});
export const send = internalAction({
  args: { event },
  handler: async (ctx, a): Promise<void> => {
    const e = await ctx.runQuery(internal.delivery.lookup, a);
    if (!e || e.state !== "queued") return;
    try {
      const url = new URL(process.env.N8N_NOTIFY_URL!);
      if (
        url.protocol !== "https:" &&
        url.hostname !== "localhost" &&
        url.hostname !== "127.0.0.1"
      )
        throw Error("HTTPS required");
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(await sign("notify", a)),
      });
      if (
        response.ok &&
        (await ctx.runQuery(internal.delivery.lookup, a))?.state === "sent"
      )
        return;
    } catch {
      /* Never log secret URLs or request data. */
    }
    await ctx.runMutation(internal.delivery.failed, a);
  },
});
export const due = internalQuery({
  args: {},
  handler: async (ctx) => {
    const date = day();
    const rows = await ctx.db
      .query("loans")
      .withIndex("due", (q) => q.eq("status", "approved").lt("end", date))
      .collect();
    return rows.map((l) => ({ loan: l._id, date }));
  },
});
// Mock delivery IS the participant-visible inbox record. No separate side effect.
export const deliver = internalMutation({
  args: {
    event: v.optional(event),
    loan: v.optional(v.id("loans")),
    date: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    if (a.event) {
      const e = await ctx.db.get(a.event);
      if (!e) throw Error("Missing event");
      if (e.state !== "sent")
        await ctx.db.patch(e._id, { sentAt: Date.now(), state: "sent" });
      return;
    }
    if (!a.loan || a.date !== day()) throw Error("Invalid reminder");
    const l = await ctx.db.get(a.loan);
    if (!l || l.status !== "approved" || l.end >= a.date) return;
    const kind = "Reminder " + a.date;
    if (
      await ctx.db
        .query("events")
        .withIndex("loan", (q) => q.eq("loan", l._id).eq("kind", kind))
        .first()
    )
      return;
    await ctx.db.insert("events", {
      loan: l._id,
      kind,
      recipient: l.borrower,
      state: "sent",
      attempts: 1,
      sentAt: Date.now(),
    });
  },
});
