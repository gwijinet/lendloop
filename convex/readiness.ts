import { query } from "./_generated/server";

// Public result is deliberately limited to one bit. Only admins see detailed diagnostics.
export const ready = query({
  args: {},
  handler: async (ctx) => {
    await ctx.db.query("tools").first();
    let url;
    try {
      url = new URL(process.env.N8N_NOTIFY_URL || "");
    } catch {
      return false;
    }
    return Boolean(
      process.env.CLERK_JWT_ISSUER_DOMAIN?.trim() &&
      (process.env.LOOP_SECRET?.trim().length ?? 0) >= 32 &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.pathname.endsWith("/webhook/lendloop-events"),
    );
  },
});
