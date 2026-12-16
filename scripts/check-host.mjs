// Read-only, unauthenticated release probe. Never forward credentials or follow redirects.
import assert from "node:assert/strict";
const url = new URL(process.argv[2]);
if (url.protocol !== "https:" || url.href !== url.origin + "/")
  throw Error("Provide only an HTTPS origin");
const res = await fetch(new URL("/api/ready", url), {
  redirect: "error",
  signal: AbortSignal.timeout(12000),
});
assert.equal(res.status, 200, "Deployment is not ready");
assert.match(res.headers.get("cache-control") ?? "", /no-store/);
const data = await res.json();
assert.ok(
  data?.ready === true && Object.keys(data).length === 1,
  "Unexpected readiness response",
);
const page = await fetch(url, {
  redirect: "error",
  signal: AbortSignal.timeout(12000),
});
assert.equal(page.status, 200);
assert.equal(page.headers.get("x-frame-options"), "DENY");
assert.equal(page.headers.get("x-content-type-options"), "nosniff");
assert.match(
  page.headers.get("content-security-policy") ?? "",
  /frame-ancestors 'none'/,
);
assert.ok((await page.text()).includes("LendLoop"), "Unexpected home page");
console.log(
  "PASS hosted readiness, page identity and headers. Verify login and workflows separately.",
);
