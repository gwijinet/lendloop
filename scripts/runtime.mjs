// Local integration only. Temporary home, test identities and loopback endpoints.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
import notifications from "../automation/notifications.json" with { type: "json" };
import overdue from "../automation/overdue.json" with { type: "json" };
import errors from "../automation/errors.json" with { type: "json" };

export async function runtime(dir, secret) {
  const bin = process.env.N8N_BIN;
  if (!bin?.startsWith("/"))
    throw Error("Set N8N_BIN to the absolute path of n8n");
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    N8N_USER_FOLDER: dir,
    N8N_LISTEN_ADDRESS: "127.0.0.1",
    N8N_HOST: "127.0.0.1",
    N8N_PORT: "34613",
    N8N_RUNNERS_BROKER_PORT: "34614",
    N8N_PROTOCOL: "http",
    GENERIC_TIMEZONE: "UTC",
    N8N_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    N8N_DIAGNOSTICS_ENABLED: "false",
    N8N_VERSION_NOTIFICATIONS_ENABLED: "false",
    N8N_TEMPLATES_ENABLED: "false",
    N8N_COMMUNITY_PACKAGES_ENABLED: "false",
    N8N_BLOCK_ENV_ACCESS_IN_NODE: "false",
    NODE_FUNCTION_ALLOW_BUILTIN: "crypto",
    LOOP_SECRET: secret,
    CONVEX_SITE_URL: "http://127.0.0.1:34611",
  };
  const daily = structuredClone(overdue);
  daily.nodes[0].parameters.rule.interval = [
    { field: "seconds", secondsInterval: 8 },
  ];
  const flows = [errors, notifications, daily].map((flow, i) => ({
    ...flow,
    id: ["LLtestFailure001", "LLtestRequest001", "LLtestOverdue001"][i],
    settings: {
      ...flow.settings,
      saveDataSuccessExecution: "all",
      ...(i ? { errorWorkflow: "LLtestFailure001" } : {}),
    },
  }));
  writeFileSync(dir + "/testflows.json", JSON.stringify(flows));
  const command = (...args) =>
    execFileSync(bin, args, {
      cwd: dir,
      env,
      timeout: 90000,
      stdio: ["ignore", "inherit", "inherit"],
    });
  command("import:workflow", "--input=testflows.json");
  for (const f of flows) command("publish:workflow", "--id=" + f.id);
  const child = spawn(bin, ["start"], {
    cwd: dir,
    env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  let db;
  async function close() {
    db?.close();
    if (child.exitCode !== null || child.signalCode) return;
    const stopped = once(child, "exit");
    child.kill();
    const timer = setTimeout(() => child.kill("SIGKILL"), 12000);
    await stopped;
    clearTimeout(timer);
  }
  try {
    for (let i = 0; i < 180; i++) {
      if (child.exitCode !== null) throw Error("n8n exited during startup");
      if (
        await fetch("http://127.0.0.1:34613/healthz/readiness").then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await wait(500);
      if (i === 179) throw Error("n8n startup timed out");
    }
    db = new DatabaseSync(dir + "/.n8n/database.sqlite", { readOnly: true });
    function latest(index, status) {
      return (
        db
          .prepare(
            "SELECT max(id) AS id FROM execution_entity WHERE workflowId=? AND status=?",
          )
          .get(flows[index].id, status).id ?? 0
      );
    }
    async function until(index, status, after) {
      for (let i = 0; i < 150; i++) {
        if (latest(index, status) > after) return;
        await wait(250);
      }
      throw Error(
        "Missing n8n execution for " + flows[index].name + " (" + status + ")",
      );
    }
    return {
      close,
      async post(scope, body) {
        const response = await fetch(
          env.CONVEX_SITE_URL + "/automation/" + scope,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        if (!response.ok) throw Error("Callback failed " + response.status);
        return response.json();
      },
      async daily() {
        const start = latest(2, "success");
        await until(2, "success", start);
      },
      async failure() {
        const id = latest(0, "success"),
          bad = latest(1, "error");
        await fetch("http://127.0.0.1:34613/webhook/lendloop-events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(15000),
        });
        await until(1, "error", bad);
        await until(0, "success", id);
        console.log("PASS malformed webhook reached n8n failure workflow");
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
