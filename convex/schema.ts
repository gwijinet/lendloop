import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const fields = {
  name: v.string(),
  category: v.string(),
  condition: v.string(),
  description: v.string(),
};
export const status = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned"),
  v.literal("cancelled"),
);
export default defineSchema({
  budgets: defineTable({
    actor: v.string(),
    action: v.string(),
    since: v.number(),
    count: v.number(),
  }).index("actorAction", ["actor", "action"]),
  moderation: defineTable({
    actor: v.string(),
    action: v.string(),
    target: v.string(),
  }),
  tools: defineTable({
    ...fields,
    owner: v.string(),
    removed: v.boolean(),
    trusted: v.boolean(),
  })
    .index("owner", ["owner"])
    .index("visible", ["removed"]),
  loans: defineTable({
    tool: v.id("tools"),
    name: v.string(),
    owner: v.string(),
    borrower: v.string(),
    start: v.string(),
    end: v.string(),
    status,
  })
    .index("tool", ["tool", "status"])
    .index("owner", ["owner"])
    .index("borrower", ["borrower"])
    .index("due", ["status", "end"]),
  events: defineTable({
    loan: v.id("loans"),
    recipient: v.string(),
    kind: v.string(),
    state: v.union(v.literal("queued"), v.literal("sent"), v.literal("failed")),
    attempts: v.number(),
    sentAt: v.optional(v.number()),
  }).index("loan", ["loan", "kind"]),
});
