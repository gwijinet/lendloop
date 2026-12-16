import { spawn, execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { ConvexHttpClient, ConvexClient } from "convex/browser";
import { anyApi } from "convex/server";
const bin = process.env.CONVEX_BACKEND;
if (!bin)
  throw Error(
    "Set CONVEX_BACKEND to the absolute path of convex-local-backend",
  );
const dir = mkdtempSync(resolve(".convex-test-")),
  url = "http://127.0.0.1:34610";
const args = [
  "--instance-name",
  "lendloop",
  "--instance-secret",
  randomBytes(32).toString("hex"),
];
import { bridge } from "./bridge.mjs";
let backend, runner;
async function start() {
  backend = spawn(
    bin,
    [
      ...args,
      "--interface",
      "127.0.0.1",
      "--port",
      "34610",
      "--site-proxy-port",
      "34611",
      "--disable-beacon",
      "test.sqlite",
    ],
    { cwd: dir, stdio: "ignore" },
  );
  for (let i = 0; i < 120; i++) {
    await wait(200);
    if (backend.exitCode !== null)
      throw Error("Backend failed to start. Check ports 34610 and 34611.");
    if (
      await fetch(url + "/version").then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
  }
  throw Error("Startup timed out");
}
async function stop() {
  if (backend?.exitCode === null && !backend.signalCode) {
    const exit = once(backend, "exit");
    backend.kill();
    await exit;
  }
}
try {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const keys = [
    {
      ...publicKey.export({ format: "jwk" }),
      alg: "RS256",
      use: "sig",
      kid: "test",
    },
  ];
  const provider = {
    type: "customJwt",
    issuer: "https://lendloop.test",
    applicationID: "local",
    algorithm: "RS256",
    jwks:
      "data:application/json;base64," +
      Buffer.from(JSON.stringify({ keys })).toString("base64"),
  };
  cpSync("convex", dir + "/convex", { recursive: true });
  cpSync("package.json", dir + "/package.json");
  symlinkSync(resolve("node_modules"), dir + "/node_modules", "dir");
  writeFileSync(
    dir + "/convex/auth.config.ts",
    "export default " + JSON.stringify({ providers: [provider] }),
  );
  // Only the isolated copy can create a historical fixture.
  writeFileSync(
    dir + "/convex/fixture.ts",
    `
  import {internalMutation} from "./_generated/server";
  export const seed=internalMutation({args:{},handler:async(ctx)=>{
   const tool=await ctx.db.insert("tools",{name:"Camp stove",owner:"maya",description:"Travel stove",category:"Camping",condition:"Good",trusted:false,removed:false})
   const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10)
   await ctx.db.insert("loans",{name:"Camp stove",tool,owner:"maya",borrower:"sam",start:yesterday,end:yesterday,status:"approved"})
  }})`,
  );
  const key = execFileSync(bin, ["keygen", "admin-key", ...args], {
    encoding: "utf8",
  }).trim();
  await start();
  const cli = (...cmd) =>
    execFileSync(resolve("node_modules/.bin/convex"), cmd, {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        CONVEX_SELF_HOSTED_URL: url,
        CONVEX_SELF_HOSTED_ADMIN_KEY: key,
        CONVEX_DISABLE_TELEMETRY: "1",
      },
      timeout: 80000,
    });
  cli("dev", "--once", "--typecheck", "disable", "--codegen", "disable");
  async function probe(expected) {
    const response = await fetch(url + "/api/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path: "readiness:ready",
        args: {},
        format: "json",
      }),
    });
    const json = await response.json();
    assert.equal(json.status, "success");
    assert.equal(json.value, expected);
  }
  await probe(false);
  cli("env", "set", "ADMIN_SUBJECTS", "operator");
  const secret = randomBytes(32).toString("hex");
  const live = process.argv.includes("--n8n");
  runner = live
    ? await (await import("./runtime.mjs")).runtime(dir, secret)
    : await bridge(secret);
  cli("env", "set", "LOOP_SECRET", secret);
  // No events exist yet. Test configuration flags without contacting any provider.
  cli("env", "set", "CLERK_JWT_ISSUER_DOMAIN", "https://issuer.example.test");
  cli(
    "env",
    "set",
    "N8N_NOTIFY_URL",
    "https://workflow.example.test/webhook/lendloop-events",
  );
  await probe(true);
  console.log(
    "PASS Convex readiness query with missing and complete fixture settings",
  );
  cli(
    "env",
    "set",
    "N8N_NOTIFY_URL",
    "http://127.0.0.1:34613/webhook/lendloop-events",
  );
  function issue(sub) {
    const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const payload =
      encode({ alg: "RS256", typ: "JWT", kid: "test" }) +
      "." +
      encode({
        iss: provider.issuer,
        aud: "local",
        iat: now,
        exp: now + 600,
        sub,
      });
    const token =
      payload +
      "." +
      sign("RSA-SHA256", Buffer.from(payload), privateKey).toString(
        "base64url",
      );
    return token;
  }
  function client(sub, live = false) {
    const c = live
      ? new ConvexClient(url, {
          logger: false,
          webSocketConstructor: WebSocket,
        })
      : new ConvexHttpClient(url, { logger: false });
    if (sub) {
      const token = issue(sub);
      c.setAuth(live ? async () => token : token);
    }
    return c;
  }
  const b = anyApi.board,
    owner = client("maya"),
    borrower = client("alex"),
    other = client("sam"),
    admin = client("operator");
  if (process.argv.includes("--lab")) {
    await owner.mutation(b.save, {
      name: "Cordless drill",
      description: "Two batteries and wood bits",
      category: "Power tools",
      condition: "Good",
    });
    await borrower.mutation(b.save, {
      name: "Garden spade",
      description: "Long ash handle",
      category: "Garden",
      condition: "Good",
    });
    cli("run", "fixture:seed", "{}");
    await runner.daily();
    const { serve } = await import("./lab.mjs");
    await serve(issue);
  } else {
    const dashboard = (c) => c.query(b.dashboard, {});
    await assert.rejects(dashboard(client()), /Sign in first/);
    const listing = {
      name: "Saw",
      description: "Hand saw",
      category: "Hand tools",
      condition: "Good",
    };
    const tool = await owner.mutation(b.save, listing);
    await assert.rejects(
      other.mutation(b.save, { ...listing, id: tool }),
      /Only the owner/,
    );
    await assert.rejects(
      other.mutation(b.trust, { tool, value: true }),
      /Admin only/,
    );
    await admin.mutation(b.trust, { tool, value: true });
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const dates = { tool, start: date, end: date };
    const loan = await borrower.mutation(b.request, dates);
    assert.equal((await dashboard(other)).loans.length, 0);
    assert.equal((await dashboard(owner)).loans[0].incoming, true);
    await assert.rejects(
      borrower.mutation(b.decide, { loan, next: "approved" }),
    );
    await owner.mutation(b.decide, { loan, next: "approved" });
    await assert.rejects(other.mutation(b.request, dates), /booked/);
    console.log(
      "PASS access controls, isolated inboxes and overlap prevention",
    );
    async function delivered() {
      for (let i = 0; i < 160; i++) {
        const [row] = (await dashboard(borrower)).loans;
        if (
          row.activity.length >= 2 &&
          row.activity.every((e) => e.state === "sent")
        )
          return;
        await wait(150);
      }
      throw Error("No signed delivery acknowledgement");
    }
    await delivered();
    console.log("PASS signed notification round trip");
    await stop();
    await start();
    assert.equal((await dashboard(client("alex"))).loans[0].status, "approved");
    await owner.mutation(b.decide, { loan, next: "returned" });
    assert.equal((await dashboard(borrower)).loans[0].status, "returned");
    console.log("PASS persistence after backend restart and return");
    const stream = client("maya", true);
    try {
      const initial = Promise.withResolvers(),
        final = Promise.withResolvers();
      const timeout = AbortSignal.timeout(15000);
      const expired = new Promise((_, reject) =>
        timeout.addEventListener("abort", () =>
          reject(Error("Subscription timed out")),
        ),
      );
      stream.onUpdate(
        b.dashboard,
        {},
        (data) => {
          if (data.loans.length === 1) initial.resolve();
          if (
            data.loans.length === 3 &&
            data.loans.some((l) => l.status === "declined")
          )
            final.resolve(data);
        },
        (e) => initial.reject(e),
      );
      await Promise.race([initial.promise, expired]);
      const ids = await Promise.all(
        [other, borrower].map((c) => c.mutation(b.request, dates)),
      );
      const attempts = await Promise.allSettled(
        ids.map((loan) =>
          client("maya").mutation(b.decide, { loan, next: "approved" }),
        ),
      );
      assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
      const update = await Promise.race([final.promise, expired]);
      assert.deepEqual(update.loans.map((l) => l.status).sort(), [
        "approved",
        "declined",
        "returned",
      ]);
      console.log("PASS concurrent approvals and live WebSocket updates");
    } finally {
      await stream.close();
    }
    if (live) await runner.failure();
    await assert.rejects(runner.post("due", {}), /401/);
    if (live) await runner.daily();
    else assert.equal(await runner.daily(), 0);
    cli("run", "fixture:seed", "{}");
    if (live) await runner.daily();
    else assert.equal(await runner.daily(), 1);
    if (live) await runner.daily();
    else assert.equal(await runner.daily(), 1);
    const overdue = (await dashboard(other)).loans.find(
      (l) => l.name === "Camp stove",
    );
    assert.equal(overdue.activity.length, 1);
    assert.ok(
      overdue.activity[0].kind.startsWith("Reminder ") &&
        overdue.activity[0].toMe,
    );
    await owner.mutation(b.decide, { loan: overdue.id, next: "returned" });
    if (live) await runner.daily();
    else assert.equal(await runner.daily(), 0);
    console.log(
      "PASS invalid signature rejection, overdue reminder, replay and return",
    );
  }
} finally {
  await runner?.close();
  await stop();
  rmSync(dir, { recursive: true, force: true });
}
