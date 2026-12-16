// Loopback-only adapter for the checked-in n8n Code nodes. No outbound destinations.
import { createServer } from "node:http";
import { once } from "node:events";
import crypto from "node:crypto";
import notifications from "../automation/notifications.json" with { type: "json" };
import overdue from "../automation/overdue.json" with { type: "json" };
export async function bridge(secret) {
  const site = "http://127.0.0.1:34611/automation/";
  function run(node, json) {
    const fn = new Function(
      "require",
      "$env",
      "$input",
      node.parameters.jsCode,
    );
    return fn(
      (name) => {
        if (name === "crypto") return crypto;
        throw Error("Unknown module");
      },
      { LOOP_SECRET: secret },
      { first: () => ({ json }) },
    ).map((x) => x.json);
  }
  async function post(scope, body) {
    const res = await fetch(site + scope, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw Error("Callback failed " + res.status);
    return res.json();
  }
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || req.url !== "/webhook/lendloop-events")
        throw Error();
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 4096) throw Error();
      }
      const [receipt] = run(notifications.nodes[1], { body: JSON.parse(raw) });
      await post("deliver", receipt);
      res.end("OK");
    } catch {
      res.writeHead(400);
      res.end();
    }
  });
  server.listen(34613, "127.0.0.1");
  await once(server, "listening");
  return {
    close: () => server.close(),
    post,
    async daily() {
      const [request] = run(overdue.nodes[1], {});
      const batch = await post("due", request);
      const reminders = run(overdue.nodes[3], batch);
      for (const item of reminders) await post("remind", item);
      return reminders.length;
    },
  };
}
