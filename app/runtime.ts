export type Setup = {
  pk?: string;
  sk?: string;
  endpoint?: string;
  hosted?: string;
  mode?: string;
  production?: boolean;
};
export function modeFor({ pk, sk, endpoint, hosted, mode, production }: Setup) {
  if (production && (mode !== "live" || !pk?.startsWith("pk_live_")))
    return "unavailable";
  if (mode === "demo") return "demo";
  if (!pk && !sk && !endpoint && !hosted && !production && !mode) return "demo";
  if (mode && mode !== "live") return "unavailable";
  const tier = pk?.match(/^pk_(test|live)_[\w-]+$/)?.[1];
  if (
    !tier ||
    !sk ||
    !new RegExp("^sk_" + tier + "_[a-zA-Z0-9_-]+$").test(sk) ||
    !endpoint
  )
    return "unavailable";
  if (
    !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.convex\.cloud$/.test(endpoint) &&
    !(
      !hosted &&
      !production &&
      /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(endpoint)
    )
  )
    return "unavailable";
  return "live";
}
export function currentMode() {
  return modeFor({
    pk: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    sk: process.env.CLERK_SECRET_KEY,
    endpoint: process.env.NEXT_PUBLIC_CONVEX_URL,
    hosted:
      process.env.VERCEL ||
      (process.env.NODE_ENV === "production" ? "1" : undefined),
    production:
      process.env.VERCEL_ENV === "production" ||
      process.env.LENDLOOP_STAGE === "production",
    mode: process.env.LENDLOOP_MODE,
  });
}
