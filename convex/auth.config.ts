const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN?.trim();
if (issuer && !/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(issuer))
  throw Error("Set CLERK_JWT_ISSUER_DOMAIN to the HTTPS issuer origin.");
// Allow first-time deployment before configuration. No issuer means no signed-in users.
export default {
  providers: issuer
    ? [{ domain: issuer.replace(/\/$/, ""), applicationID: "convex" }]
    : [],
};
