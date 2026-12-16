import { afterEach, it, expect, vi } from "vitest";
import { GET } from "../app/api/ready/route";
import { modeFor } from "../app/runtime";
const settings = {
  pk: "pk_test_sample",
  sk: "sk_test_sample",
  endpoint: "https://lendloop-123.convex.cloud",
  hosted: "1",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("keeps unconfigured hosted builds out of the demo", () => {
  expect(modeFor({})).toBe("demo");
  expect(modeFor({ hosted: "1" })).toBe("unavailable");
  expect(modeFor({ hosted: "1", mode: "demo" })).toBe("demo");
  expect(modeFor({ mode: "live" })).toBe("unavailable");
  expect(modeFor(settings)).toBe("live");
  expect(modeFor({ ...settings, sk: "sk_live_sample" })).toBe("unavailable");
  expect(modeFor({ ...settings, endpoint: "http://localhost:3210" })).toBe(
    "unavailable",
  );
});
it("exposes only a boolean and fails closed on unreachable or incomplete deployments", async () => {
  vi.stubEnv("LENDLOOP_MODE", "live");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", settings.pk);
  vi.stubEnv("CLERK_SECRET_KEY", settings.sk);
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", settings.endpoint);
  const request = vi
    .fn()
    .mockRejectedValueOnce(Error("private provider details"))
    .mockResolvedValueOnce(Response.json({ status: "success", value: false }))
    .mockResolvedValueOnce(Response.json({ status: "success", value: true }));
  vi.stubGlobal("fetch", request);
  for (const expected of [503, 503, 200]) {
    const res = await GET();
    expect(res.status).toBe(expected);
    expect(await res.json()).toEqual({ ready: expected === 200 });
    expect(res.headers.get("cache-control")).toBe("no-store");
  }
  expect(JSON.stringify(request.mock.calls)).not.toContain(settings.sk);
});
it("requires explicit live mode and paired live keys for production", () => {
  const live = {
    ...settings,
    production: true,
    pk: "pk_live_fixture",
    sk: "sk_live_fixture",
    mode: "live",
  };
  expect(modeFor(live)).toBe("live");
  for (const change of [
    { mode: "demo" },
    { mode: undefined },
    { sk: "sk_live_" },
    { sk: "sk_live_a b" },
    { ...settings },
    { endpoint: "http://localhost:3000", hosted: undefined },
  ])
    expect(modeFor({ ...live, ...change })).toBe("unavailable");
});

it("allows regional Convex Cloud endpoints but rejects lookalike origins", () => {
  const endpoint = "https://sample-123.eu-west-1.convex.cloud";
  expect(modeFor({ ...settings, endpoint })).toBe("live");
  for (const invalid of [endpoint + ".example.com", endpoint + "/path", endpoint.replace("https:", "http:")]) {
    expect(modeFor({ ...settings, endpoint: invalid })).toBe("unavailable");
  }
});
