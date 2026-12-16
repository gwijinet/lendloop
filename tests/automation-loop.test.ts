import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { runtime } from "../scripts/runtime.mjs";

// Explicit opt-in. Only temporary loopback services and fictional accounts.
it.runIf(process.env.LENDLOOP_RUN_N8N === "1")(
  "routes loan events and scheduled reminders through n8n and the Convex HTTP handlers",
  async () => {
    const secret = randomBytes(32).toString("hex");
    const dir = mkdtempSync(join(tmpdir(), "loop-check-"));
    const t = convexTest(schema, import.meta.glob("../convex/**/*.ts"));
    vi.stubEnv("LOOP_SECRET", secret);
    vi.stubEnv(
      "N8N_NOTIFY_URL",
      "http://127.0.0.1:34613/webhook/lendloop-events",
    );
    const server = createServer(async (req, res) => {
      try {
        let body = "";
        for await (const part of req) body += part;
        const output = await t.fetch(req.url!, { method: "POST", body });
        res.writeHead(output.status, { "content-type": "application/json" });
        res.end(await output.text());
      } catch {
        res.writeHead(500);
        res.end();
      }
    });
    let runner;
    try {
      server.listen(34611, "127.0.0.1");
      await once(server, "listening");
      runner = await runtime(dir, secret);
      const owner = t.withIdentity({ subject: "owner" });
      const borrower = t.withIdentity({ subject: "borrower" });
      const tool = await owner.mutation(api.board.save, {
        name: "Rake",
        category: "Garden",
        condition: "Good",
        description: "Folding",
      });
      const day = (offset: number) =>
        new Date(Date.now() + 86400000 * offset).toISOString().slice(0, 10);
      const loan = await borrower.mutation(api.board.request, {
        tool,
        start: day(0),
        end: day(1),
      });
      const events = () => t.run((ctx) => ctx.db.query("events").collect());
      const delivered = async (kind: string, recipient: string) => {
        await expect
          .poll(
            async () =>
              (await events()).filter(
                (e) =>
                  e.kind === kind &&
                  e.state === "sent" &&
                  e.recipient === recipient,
              ).length,
            { timeout: 30000 },
          )
          .toBe(1);
      };
      await delivered("pending", "owner");
      await owner.mutation(api.board.decide, { loan, next: "approved" });
      await delivered("approved", "borrower");
      await t.run((ctx) =>
        ctx.db.patch(loan, { start: day(-2), end: day(-1) }),
      );
      await runner.daily();
      await runner.daily();
      await delivered("Reminder " + day(0), "borrower");
      await owner.mutation(api.board.decide, { loan, next: "returned" });
      await delivered("returned", "borrower");
      await runner.daily();
      expect(await events()).toHaveLength(4);
      await runner.failure();
    } finally {
      await runner?.close();
      server.close();
      vi.unstubAllEnvs();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  540000,
);
