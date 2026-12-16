# Release decision · 7.1 RC2

**Hold live traffic.** This candidate is ready for private review. See [test evidence](verification.md). The HTML simulation has fictional users and no persistent backend.

## Assignment coverage

| Review area | Implementation | Evidence to check |
| --- | --- | --- |
| Public catalog and sign-in | app/board.tsx and convex/board.ts | Public projection test, then verify Clerk in a signed-out window |
| Listing, booking and return | app/workspace.tsx and convex/board.ts | Calendar, overlap and ownership tests |
| Administrator permissions | convex/board.ts | Trust, removal, retry and audit tests |
| Changes and overdue reminders | automation/notifications.json and automation/overdue.json | Signed callbacks, repeat delivery tests and loan activity |
| Failure handling | automation/errors.json and convex/delivery.ts | Malformed webhook, retry exhaustion and operator retry |
| Setup and deployment | README.md and compose.yaml | Run the clean build and container checks |

Keep this repository private until sharing is approved. Confirm reviewer access before submitting the repository URL. Keep local environment files, test databases and credentials out of Git.

## Before opening traffic

1. In a clean Node 24 checkout run `npm ci`, `npm run verify` and `npm run check:docker`. The last command requires Docker Compose and a running daemon. Review dependency advisories and resolve any material findings.
2. Follow the connected setup in the README on an isolated development deployment. Select the existing LendLoop project. Verify Clerk sign-in, sign-out, session switching, borrower isolation and administrator permissions using [the review guide](review.md). Check real mobile and desktop browsers.
3. Keep production data separate. Configure the production Convex issuer, operator IDs and webhook environment before deploying with `npx convex deploy` from an authenticated checkout. Confirm the target project first. Publish the n8n error handler before the dependent workflows. Keep the editor private. Back up the database, workflow definitions and encryption key separately and rehearse recovery in isolation.
4. Set LENDLOOP_STAGE=production and LENDLOOP_MODE=live on the Next.js host. Provide the paired live Clerk keys and production Convex public URL at build and runtime. Vercel production also selects strict mode automatically. Never put n8n secrets in the web host. Run `npm run check:cloud` only in a trusted local setup with the combined variables. It checks format and pairing, not connectivity.
5. Before opening access, run `npm run check:host -- https://your-host.example` with the actual HTTPS origin. This probe expects a directly accessible endpoint and sends no credentials. A protected preview may require separate authenticated checks. Verify the real sign-in and a complete loan cycle with dedicated accounts. Confirm the daily 06:00 UTC execution and one receipt per overdue loan per day.
6. Monitor readiness failures, exhausted events and missed schedules. Assign an operator to review failed runs. Agree on retention for identity-linked records and test expected load before expanding beyond a small neighborhood.

## Operational defaults

Each member can save ten listings or edits and create fifteen requests per separate 60-second window. Cancellations and returns remain available. The moderation table stores actor subject, action, target reference and Convex creation time for administrator trust changes, removals and retries. There is no public query for this table. Webhook requests time out after 20 seconds and use the existing retry path.

## Rollback

If access checks fail, close public access immediately. Pause affected workflows and preserve failed event IDs. Restore the prior verified web build and compatible Convex functions. Keep the new tables while older code is active and check compatibility in staging before changing schema. Restore the previous workflow exports and matching secrets, then repeat readiness and role checks. Replay only unresolved events. On a first deployment without a known good version, keep the service closed until the defect is corrected.
