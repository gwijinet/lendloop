import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { sign, verify } from "./sign";
const http = httpRouter();
for (const scope of ["due", "deliver", "remind"]) {
  http.route({
    path: "/automation/" + scope,
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      let input;
      try {
        const body = await req.text();
        if (body.length > 4096) throw Error();
        input = await verify(scope, JSON.parse(body));
      } catch {
        return new Response("Unauthorized", { status: 401 });
      }
      if (scope === "due")
        return Response.json(
          await sign("batch", await ctx.runQuery(internal.delivery.due, {})),
        );
      if (scope === "deliver" && typeof input?.event === "string")
        await ctx.runMutation(internal.delivery.deliver, {
          event: input.event,
        });
      else if (
        scope === "remind" &&
        typeof input?.loan === "string" &&
        typeof input.date === "string"
      )
        await ctx.runMutation(internal.delivery.deliver, {
          loan: input.loan,
          date: input.date,
        });
      else return new Response("Bad input", { status: 400 });
      return Response.json({ ok: true });
    }),
  });
}
export default http;
