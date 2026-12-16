import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const cryptoCode = `
const crypto = require("crypto");
const secret = $env.LOOP_SECRET;
if (!secret || secret.length < 32) throw Error("Missing key");
function mac(scope,ts,payload) {
 return crypto.createHmac("sha256", secret).update([scope,ts,payload].join(".")).digest("hex");
}
function wrap(scope,value){
 const ts=Date.now(),payload=JSON.stringify(value);
 return {json:{ts,payload,mac:mac(scope,ts,payload)}};
}
function read(scope,data){
 const {ts,payload,mac:sig}=data;
 if(!Number.isSafeInteger(ts)||Math.abs(Date.now()-ts)>300000||typeof payload!=="string"||typeof sig!=="string"||!/^[a-f0-9]{64}$/.test(sig)||!crypto.timingSafeEqual(Buffer.from(sig,"hex"),Buffer.from(mac(scope,ts,payload),"hex"))) throw Error("Rejected envelope");
 return JSON.parse(payload);
}`;
const node = (name, type, typeVersion, parameters) => ({
  name,
  type: "n8n-nodes-base." + type,
  typeVersion,
  parameters,
  id: randomUUID(),
});
const code = (name, source) =>
  node(name, "code", 2, { jsCode: cryptoCode + "\n" + source });
const post = (scope) => ({
  ...node("POST " + scope, "httpRequest", 4.2, {
    method: "POST",
    url: '={{ $env.CONVEX_SITE_URL + "/automation/' + scope + '" }}',
    sendBody: true,
    contentType: "raw",
    rawContentType: "application/json",
    body: "={{ JSON.stringify($json) }}",
    options: { timeout: 10000 },
  }),
  retryOnFail: true,
  maxTries: 3,
  waitBetweenTries: 1500,
});
function save(file, name, nodes) {
  const connections = {};
  nodes.forEach((n, i) => {
    n.position = [240 * i, 0];
    if (i)
      connections[nodes[i - 1].name] = {
        main: [[{ node: n.name, type: "main", index: 0 }]],
      };
  });
  writeFileSync(
    new URL(file + ".json", import.meta.url),
    JSON.stringify(
      {
        name,
        nodes,
        connections,
        active: false,
        settings: {
          executionOrder: "v1",
          timezone: "UTC",
          saveDataErrorExecution: "all",
          saveDataSuccessExecution: "none",
        },
      },
      null,
      2,
    ) + "\n",
  );
}
save("notifications", "LendLoop • Request activity", [
  {
    ...node("Receive event", "webhook", 2, {
      httpMethod: "POST",
      path: "lendloop-events",
      responseMode: "lastNode",
      options: {},
    }),
    webhookId: randomUUID(),
  },
  code(
    "Verify and address mock inbox",
    'const {event}=read("notify",$input.first().json.body); return [wrap("deliver",{event})];',
  ),
  post("deliver"),
]);
save("overdue", "LendLoop • Daily overdue", [
  node("Every morning", "scheduleTrigger", 1.2, {
    rule: {
      interval: [
        {
          field: "days",
          daysInterval: 1,
          triggerAtHour: 6,
          triggerAtMinute: 0,
        },
      ],
    },
  }),
  code("Sign lookup", 'return [wrap("due",{})];'),
  post("due"),
  code(
    "Verify and dispatch per borrower",
    'return read("batch",$input.first().json).map(row=>wrap("remind",row));',
  ),
  post("remind"),
]);
save("errors", "LendLoop • Failure log", [
  node("Failed execution", "errorTrigger", 1, {}),
  node("Record redacted failure", "code", 2, {
    jsCode:
      "const run=$input.first().json; const incident={workflow:run.workflow?.name,execution:run.execution?.id,node:run.execution?.lastNodeExecuted,at:new Date().toISOString()}; console.error(JSON.stringify(incident)); return [{json:incident}];",
  }),
]);
