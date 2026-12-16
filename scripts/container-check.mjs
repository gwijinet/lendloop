// Runs entirely inside a disposable container. Only synthetic inbox events are used.
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes, createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { runtime } from "./runtime.mjs";
const secret = randomBytes(32).toString("hex");
const dir = mkdtempSync(join(tmpdir(), "lendloop-"));
const mac = (scope, ts, payload) =>
  createHmac("sha256", secret)
    .update([scope, ts, payload].join("."))
    .digest("hex");
function envelope(scope, value) {
  const ts = Date.now(),
    payload = JSON.stringify(value);
  return { ts, payload, mac: mac(scope, ts, payload) };
}
const row = { loan: "fixture", date: new Date().toISOString().slice(0, 10) };
let delivery = false,
  reminder = false,
  runner;
const server = createServer(async (req, res) => {
  try {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { ts, payload, mac: sig } = JSON.parse(body);
    const scope = req.url.split("/").pop();
    assert.equal(sig, mac(scope, ts, payload));
    assert.ok(Math.abs(ts - Date.now()) < 300000);
    const data = JSON.parse(payload);
    if (scope === "deliver") {
      assert.deepEqual(data, { event: "demo" });
      delivery = true;
    } else if (scope === "remind") {
      assert.deepEqual(data, row);
      reminder = true;
    } else assert.equal(scope, "due");
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(scope === "due" ? envelope("batch", [row]) : { ok: true }),
    );
  } catch {
    res.writeHead(400);
    res.end();
  }
});
try {
  server.listen(34611, "127.0.0.1");
  await once(server, "listening");
  runner = await runtime(dir, secret);
  await runner.daily();
  assert.ok(reminder);
  const response = await fetch(
    "http://127.0.0.1:34613/webhook/lendloop-events",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope("notify", { event: "demo" })),
      signal: AbortSignal.timeout(30000),
    },
  );
  assert.ok(response.ok && delivery);
  await runner.failure();
  console.log(
    "PASS n8n workflow import, webhook, signed callbacks and schedule with a synthetic HTTP service",
  );
} finally {
  await runner?.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
