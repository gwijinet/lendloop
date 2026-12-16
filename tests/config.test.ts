import { it, expect } from "vitest";
import { issues } from "../scripts/config.mjs";
const sample = {
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_example",
  CLERK_SECRET_KEY: "sk_test_example",
  NEXT_PUBLIC_CONVEX_URL: "https://sample-123.convex.cloud",
  CONVEX_SITE_URL: "https://sample-123.convex.site",
  LOOP_SECRET: "a".repeat(40),
  N8N_ENCRYPTION_KEY: "b".repeat(40),
};
it("checks cloud key format and URL pairing locally", () => {
  expect(issues(sample)).toEqual([]);
  expect(issues({})).toHaveLength(5);
});
it("reports mismatched environments and reused keys without printing values", () => {
  const result = issues({
    ...sample,
    CLERK_SECRET_KEY: "sk_live_example",
    CONVEX_SITE_URL: "https://other.convex.site",
    LOOP_SECRET: sample.N8N_ENCRYPTION_KEY,
  });
  expect(result).toHaveLength(3);
  expect(result.join(" ")).not.toContain(sample.N8N_ENCRYPTION_KEY);
});

it("fails production preflight with development keys or implicit mode", () => {
  const production = {
    ...sample,
    LENDLOOP_STAGE: "production",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_sample",
    CLERK_SECRET_KEY: "sk_live_sample",
  };
  expect(issues(production)).toHaveLength(1);
  expect(issues({ ...production, LENDLOOP_MODE: "live" })).toEqual([]);
  expect(
    issues({ ...sample, VERCEL_ENV: "production", LENDLOOP_MODE: "live" }),
  ).toHaveLength(1);
});

it("accepts regional Convex URLs only with matching site origins", () => {
  const regional = {
    ...sample,
    NEXT_PUBLIC_CONVEX_URL: "https://sample-123.eu-west-1.convex.cloud",
    CONVEX_SITE_URL: "https://sample-123.eu-west-1.convex.site",
  };
  expect(issues(regional)).toEqual([]);
  expect(issues({ ...regional, CONVEX_SITE_URL: sample.CONVEX_SITE_URL })).toHaveLength(1);
  expect(issues({ ...regional, NEXT_PUBLIC_CONVEX_URL: regional.NEXT_PUBLIC_CONVEX_URL + ".example.com" })).toHaveLength(1);
});
