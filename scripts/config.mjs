// Local checks only. Never print credentials or make requests to external services.
export function issues(env) {
  const result = [];
  const pk = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "";
  const sk = env.CLERK_SECRET_KEY || "";
  const tier = /^pk_(test|live)_[\w-]+$/.exec(pk)?.[1];
  if (!tier) result.push("Add a Clerk publishable key");
  if (!/^sk_(test|live)_[\w-]+$/.test(sk))
    result.push("Add a Clerk secret key");
  else if (tier && !sk.startsWith("sk_" + tier + "_"))
    result.push("Use the same Clerk environment for both keys");
  if (env.LENDLOOP_STAGE === "production" || env.VERCEL_ENV === "production") {
    if (tier !== "live" || env.LENDLOOP_MODE !== "live")
      result.push("Production requires live mode and live Clerk keys");
  }
  const cloud = env.NEXT_PUBLIC_CONVEX_URL || "";
  if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.convex\.cloud$/.test(cloud))
    result.push("Set the Convex Cloud deployment URL without a trailing slash");
  else if (env.CONVEX_SITE_URL !== cloud.replace(/\.cloud$/, ".site"))
    result.push("Match CONVEX_SITE_URL to the Convex Cloud deployment");
  for (const key of ["LOOP_SECRET", "N8N_ENCRYPTION_KEY"]) {
    if ((env[key]?.trim().length ?? 0) < 32)
      result.push("Set " + key + " to at least 32 characters");
  }
  if (env.LOOP_SECRET && env.LOOP_SECRET === env.N8N_ENCRYPTION_KEY)
    result.push("Use independent webhook and encryption keys");
  return result;
}
if (import.meta.main) {
  for (const file of [".env.local", ".env"])
    try {
      process.loadEnvFile(file);
    } catch (err) {
      if (err.code !== "ENOENT") throw Error("Cannot load " + file);
    }
  const errors = issues(process.env);
  for (const error of errors) console.error("• " + error);
  if (errors.length) process.exitCode = 1;
  else
    console.log(
      "Local cloud configuration format passed. Check Clerk sign-in, Convex deployment variables and the n8n webhook separately.",
    );
}
