// Test the compiled application with no credentials. Require a clean checkout.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
const socket = createServer();
socket.listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const origin = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  {
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      LENDLOOP_STAGE: "production",
      LENDLOOP_MODE: "live",
      CLERK_SECRET_KEY: "",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
      NEXT_PUBLIC_CONVEX_URL: "",
    },
  },
);
try {
  let res;
  for (let i = 0; i < 60 && server.exitCode === null; i++) {
    try {
      res = await fetch(origin + "/api/ready", {
        signal: AbortSignal.timeout(5000),
      });
      break;
    } catch {
      await delay(250);
    }
  }
  assert.equal(res?.status, 503);
  assert.deepEqual(await res.json(), { ready: false });
  assert.match(res.headers.get("cache-control"), /no-store/);
  const page = await fetch(origin, { signal: AbortSignal.timeout(10000) });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /live library is temporarily unavailable/);
  for (const r of [res, page]) {
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.has("x-powered-by"), false);
    assert.match(
      r.headers.get("content-security-policy"),
      /frame-ancestors 'none'/,
    );
  }
  console.log(
    "PASS compiled production server, missing credentials, readiness and headers",
  );
} finally {
  if (server.exitCode === null) {
    const done = once(server, "exit");
    server.kill();
    const timer = setTimeout(() => server.kill("SIGKILL"), 5000);
    await done;
    clearTimeout(timer);
  }
}
