# LendLoop 7.1 RC2

[Release checks and rollback](docs/release.md) · [Assignment coverage](docs/release.md#assignment-coverage)

Borrow what you need. Share what you have.

A neighborhood tool library built with Next.js App Router, TypeScript, Clerk, Convex and n8n. The public catalog contains just names and categories. Neighbors reserve date ranges, lenders control handoff and return, and a private activity feed doubles as a mock notification inbox.

![Sample catalog at desktop width](docs/preview.png)

## Follow up on loans

Browse highlights overdue items you borrowed and pending requests for your tools. Select either count to open the corresponding filtered list. The live app offers a retry if authentication or loading stalls. A signed-in Clerk session must match the Convex identity before the member view opens.

## Pick dates

Open **Request dates** to see a [two-week calendar](docs/calendar.png). Choose a pickup and return day, or choose the same date twice for one day. Booked days are crossed out. A return date cannot cross a confirmed booking. Use **Clear dates** to choose a later slot. The server checks availability again at request and approval.

## Review the release

[Verification results](docs/verification.md) · [Five-minute walkthrough](docs/review.md) · [Loan overview](docs/operations.png)

The admin overview counts pending requests, active loans, overdue items and returns across all loans. The status filter changes only the list. Admins can retry a failed notification in recent activity. The server checks the role and current state, then queues the original event so repeated clicks cannot create duplicate inbox records.

Open **Admin → All loans** in the standalone demo. The garden spade starts with a simulated delivery failure. Select **Retry delivery** and watch the failed count fall to zero. Reset restores the original fixtures. In connected mode, admins see unresolved deliveries even after newer loan activity arrives. Missing deployment settings appear as configuration warnings without exposing any secret values.

## Try a loan in under a minute

Use **Try the demo** in the unconfigured app, or open the standalone HTML demo directly in your browser. All three fictional profiles share temporary browser memory. Refreshing or pressing Reset discards changes. The simulation does not grant real access, persist data or invoke automation. It reuses the live workspace components and supplies local actions.

1. As Alex, select **Request dates** on the cordless drill and **Next 3 days**. Submit the request.
2. Change the profile to Maya. Under **Incoming requests**, approve the drill. Switch back to Alex to inspect the booking under **My requests**.
3. Switch to Maya to mark the drill returned. Use Admin to review all loans and manage the trust badge. The sample camping tent has a future reservation for testing overlapping dates.
4. To rebuild the standalone HTML after installing dependencies, run `npm run preview`. It embeds the illustration, fonts, styles and scripts and does not need a server.

[Member catalog](docs/workspace.png) · [Mobile booking](docs/mobile.png)

## Run locally

Use Node 24 and npm. The first four commands need no service accounts.

```sh
npm ci
npm run verify
LENDLOOP_MODE=demo npm start
```

Open http://localhost:3000. The command above explicitly selects a local simulation. For automatic demo mode use npm run dev without credentials. A compiled server without settings stays unavailable. Use the setup below to run the actual app. Restart the dev server after changing environment variables. Rebuild before using npm start with new public keys.

## Demonstrate real-time lending locally

Run this on a trusted Linux or macOS development machine with Node 24 after `npm ci`. Use the official [Convex local backend](https://github.com/get-convex/convex-backend/releases) executable for your system. The tested binary was precompiled-2026-11-30-e48d3c8. A compatible version needs the `keygen admin-key` subcommand. The binary is separate from this archive.

```sh
export CONVEX_BACKEND=/absolute/path/to/convex-local-backend
npm run integration
npm run lab
```

Open [the local lab](http://127.0.0.1:34612) and launch **Alex** and **Maya** in separate tabs. Keep Maya on Incoming requests. As Alex, request the drill for the next three days and open My requests. Approve as Maya and watch Alex's tab update. Reload Alex's tab, then mark the drill returned as Maya. Sam has a separate overdue stove loan. Open Sam’s requests to check the reminder. Operator can moderate listings and see all loans.

The lab uses the shared member UI and real Convex functions on loopback ports 34610–34613. Anyone on this machine can select any lab identity. Use fictional data only. The harness generates temporary signing keys and replaces the auth configuration in an isolated copy. Production uses Clerk exclusively. The lab database survives page reloads and clears on normal shutdown with Ctrl+C. The integration command separately restarts the database process to verify persistence. Neither command connects to a hosted deployment or runs n8n. The local adapter in scripts/bridge.mjs executes the exported Code node bodies and sends signed HTTP requests to Convex. The integration test checks notification receipts, invalid signatures and two daily runs against one overdue loan. The lab runs the overdue check once at startup. Verify the actual n8n schedule, HTTP nodes, runner and error workflow separately.

## Run the local n8n integration

Use Node 24 and the Convex backend described above. In a separate directory install the test runtime. Keep the n8n installation outside the app and use a trusted local machine. Only the generated test configuration uses the accelerated eight-second schedule.

```sh
export CONVEX_BACKEND=/absolute/path/to/convex-local-backend
export LL_RUNTIME="$(mktemp -d)"
npm install --prefix "$LL_RUNTIME" --legacy-peer-deps --no-audit --no-fund n8n@2.50.12
export N8N_BIN="$LL_RUNTIME/node_modules/.bin/n8n"
npm run integration:n8n
```

For interactive testing, run `npm run lab:n8n` with those same variables, then open the lab link above. The lab uses fictional identities and a separate local database. Stop it before starting another test. Ports 34610 through 34614 must be free. The npm runtime is pinned for isolated tests. Use the container configuration below for a durable installation.

The harness imports the three JSON exports, publishes the failure handler first, links it to both workflows and starts a temporary loopback instance. The test deliberately posts an unsigned envelope. Expect a rejection followed by a successful failure-handler check. It verifies reminder replay against the borrower inbox. Generated keys, execution history and the test database live in a temporary directory removed on normal shutdown. The checked-in schedule stays at 06:00 UTC.

## Verify the integration independently

**Real n8n with an in-memory backend.** If the Convex executable is unavailable, set only N8N_BIN as above and run `npm run test:automation`. Node 24 runs the exported workflows in a disposable n8n process. A loopback adapter forwards signed HTTP requests to the actual Convex routes in convex-test. The test checks the owner receipt, borrower approval, two accelerated daily runs, one borrower reminder, return, another daily run and the failure workflow. Do not run it alongside the lab. The default suite skips this optional test to avoid starting an external process implicitly.

**Four browser sessions.** Start a fresh disposable instance with `npm run lab:n8n`. In a second terminal, from this directory, run the following commands with Python 3 and Node 24 available.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install playwright
python3 -m playwright install chromium
npm run check:browser
```

The script only opens the local lab on port 34612. It uses four separate browser contexts and changes the fictional records. Restart the lab before repeating the test. It checks approval, live updates, persistence after a reload, isolation, trust propagation, moderation and reminder deduplication. Set CHROMIUM_PATH only to use an existing Chromium executable.

**Container test.** Run `npm run check:docker -- --validate` to validate Compose, then `npm run check:docker` on a Docker host with the Compose plugin. A unique disposable Compose project starts the pinned image, imports the three workflows and checks signed delivery, scheduling and the error handler with a synthetic HTTP receiver. The script removes only this temporary project's volume on exit. The synthetic receiver runs inside the test container, so verify connectivity to hosted Convex separately. The optional Docker check in GitHub Actions is manually triggered.

## Deployment checklist

1. Use separate Clerk development and Convex development projects. Enable the [Clerk integration](https://docs.convex.dev/auth/clerk) and configure the issuer before accepting sign-ins. A new deployment without an issuer has zero trusted providers.
2. Configure a private Next.js preview with `LENDLOOP_MODE=live`, both Clerk keys and `NEXT_PUBLIC_CONVEX_URL`. Rebuild after changing public values. The Vercel environment flag prevents automatic sample mode if settings are absent. Use `LENDLOOP_MODE=demo` only for a deliberate simulation.
3. Configure the Convex deployment and n8n separately as described below. Keep the Clerk secret in Next.js, the webhook secret in Convex and n8n, and the encryption key in n8n.
4. Check `GET /api/ready`. A 200 means the app accepted its local settings, reached the Convex query and received a positive configuration flag. A 503 signals demo mode, incomplete configuration or a failed query. This endpoint never returns user or provider details. It cannot confirm issuer ownership, sign-in or delivery.
5. Before release, run the [connected review](docs/review.md) in two independent sessions. Check the borrower inbox, the lender's queue and the error workflow. Stop rollout on any failed check. Revert the preview to the previous build if needed.

## Connect the real services

1. Create a Clerk development application. Enable its Convex integration and ensure a JWT template named `convex` has audience `convex`. Record the issuer URL and development keys. See [Clerk integration](https://docs.convex.dev/auth/clerk).
2. Copy the example file with `cp .env.example .env`. Add Clerk keys and generate two independent random values with `openssl rand -hex 32` for LOOP_SECRET and N8N_ENCRYPTION_KEY. Never commit .env. Keep the encryption key stable for the life of your n8n volume.
3. Run `npx convex dev` and choose an isolated development project. Allow the CLI to generate its configuration and bindings. If the first sync asks for the Clerk issuer, set it in the Convex deployment dashboard and restart the command. Put the deployment URL ending in .convex.cloud into NEXT_PUBLIC_CONVEX_URL and the corresponding .convex.site URL into CONVEX_SITE_URL, without trailing slashes. Check .env.local for overrides generated by the CLI. Leave the CLI running.
4. Set these values directly in **Convex deployment settings**. Local Next.js variables do not propagate there automatically.

| Variable | Value |
| --- | --- |
| CLERK_JWT_ISSUER_DOMAIN | Clerk issuer URL including https |
| ADMIN_SUBJECTS | Optional comma-separated Clerk user IDs for trusted operators. Empty grants no admin permissions |
| LOOP_SECRET | Same random key as the n8n instance, at least 32 characters |
| N8N_NOTIFY_URL | HTTPS production webhook URL ending in /webhook/lendloop-events |

5. In another terminal run `docker compose up -d`. Open http://localhost:5678, set up the local owner and import the three files from automation using **Import from File**. Save and publish **Failure log** first. Select it as the error workflow in the settings of both other workflows. Save and publish the notification and overdue workflows. The error trigger is invoked by failures in automatic executions. Keep failed execution logging enabled. Run history and the redacted error log provide diagnostics. The JSON files are ready to import. The optional generator is `node automation/build.mjs`.
6. Convex Cloud cannot reach your laptop's localhost. Use a dedicated n8n host or an HTTPS reverse proxy that forwards only POST /webhook/lendloop-events to the local production webhook. Never expose the editor or test webhook. Supply that address to Convex as N8N_NOTIFY_URL. Docker Compose binds the editor to loopback. Its explicit environment access and crypto allowance are for this isolated single-owner instance only. Do not import untrusted workflows or share editor access. Deployments using external task runners need the crypto allowance on the runner too.
7. Run `npm run dev` in another terminal. Sign in with separate test accounts in two browser profiles. The first account can add tools immediately. Use the [walkthrough](docs/review.md) to check both integrations.

Run `npm run check:cloud` from the app directory to catch mismatched Clerk key types, incorrect Convex Cloud URL pairs and reused encryption keys. This offline format check reads environment variables and .env.local or .env. It cannot verify remote credentials or deployment settings. Run the [connected review](docs/review.md) with development accounts before using real data.

### Runtime configuration boundaries

| Runtime | Source |
| --- | --- |
| Next.js | NEXT_PUBLIC_CONVEX_URL and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY are public. CLERK_SECRET_KEY stays server-side |
| Convex | Deployment settings listed above |
| n8n | Compose passes only LOOP_SECRET, CONVEX_SITE_URL and N8N_ENCRYPTION_KEY from the local file, plus runtime flags |

## Design and review map

- **app/board.tsx** checks Clerk and Convex sign-in state. **app/member.tsx** hides cached data during identity changes, reports connection status and connects the live APIs. **app/workspace.tsx** renders guest, borrower, lender and moderation views. **app/dates.ts** finds the earliest available one-, three- or seven-day block. The backend independently checks every requested range. Clerk handles sign-in. Convex subscriptions update after writes. A day key refreshes availability across UTC midnight, while the server computes the actual date.
- **convex/board.ts** derives identity from the verified JWT. Callers cannot provide owner, borrower or role claims. An admin can remove any tool, see all loans and change trust for a lender across listings. Admins cannot impersonate owners to edit or approve. Members may cancel their own pending requests. Only the lender records a return.
- An approval reads confirmed reservations inside the same Convex mutation as the write. Overlapping pending requests are declined atomically. Date ranges include both endpoints. A pending request never blocks a tool. An overdue item blocks new bookings until return. A future reservation does not hide today's availability. Removal hides the listing, declines pending requests and preserves existing obligations and loan history.
- **convex/delivery.ts** queues notifications in the same transaction as the loan change. n8n receives only an opaque event ID and invokes the mock inbox delivery endpoint. The recipient is resolved in Convex. The callback changes a single event to sent. The activity list shows up to three events per loan. “Sent” means recorded in-app, never an email receipt.
- Daily at 06:00 UTC the scheduled workflow signs a request to POST /automation/due. Convex returns a signed list of overdue loan IDs and the UTC date. n8n verifies it and sends one signed POST /automation/remind per loan. The write checks that the loan is still overdue and creates one borrower notification per loan per UTC day. The notification record is the write-back. There is no separate non-atomic external send.
- **convex/sign.ts** and the workflow code authenticate the exact UTF-8 string `scope.timestamp.payload` with HMAC-SHA256, lowercase hex and millisecond timestamps. Scopes notify, deliver, due, batch and remind prevent cross-route reuse. Verification allows five minutes of clock skew. Replays within the window cannot duplicate a delivered event or daily reminder. Use TLS for transport confidentiality. No names, addresses, contact details, descriptions or account IDs are sent to n8n.
- Failed HTTP nodes retry up to three times. Unacknowledged notification actions retry after 10, 30, 90 and 270 seconds and then expose failure on the loan and in Convex logs. A late signed receipt can reconcile the event. An operator can rerun a failed daily workflow safely on the same day. Failed execution data can contain short-lived signed envelopes, so restrict access and retention.

## Privacy in sensitive settings

The notification workflow receives an opaque event reference. Convex resolves the recipient and retains the loan details. A signed message authenticates its source but does not encrypt its contents. Use HTTPS and restrict access to execution history. For a healthcare application I would keep clinical details out of notifications and logs, require fresh authorization before showing a record, audit access and enforce a documented retention policy. This demonstration uses fictional tool loans only.

## Production priorities

Use paginated catalogs and overdue batches, normalize lender profiles instead of copying trust across listings, and add tenant or neighborhood boundaries before sharing beyond one community. Expand the per-member write limits and moderation log with edge throttling, public-name moderation, data deletion policies and key rotation with separate inbound and outbound keys. Add a watchdog for stuck queued jobs, alerts for a missing daily run and a dead-letter replay screen. A real notification provider should support stable idempotency keys and delivery receipts. Handle early pickup, extensions and late returns affecting future reservations explicitly. Enforce the release checks before opening traffic.

## Verification scope

The test suite exercises Convex functions in convex-test, component behavior with mocked hooks in jsdom, and the actual exported Code node bodies with a small input adapter. No external accounts are required for these tests. The separate integration command verifies permission checks, four signed test identities, overlapping approvals, WebSocket updates and persistence against a local Convex process. The n8n integration command adds a local n8n runtime with the JavaScript runner, HTTP callbacks, an accelerated schedule and error handling. The [clean GitHub build](https://github.com/gwijinet/lendloop/actions/runs/49746440694) and [Docker workflow test](https://github.com/gwijinet/lendloop/actions/runs/49746619112) passed on the RC2 source. The [four-session Chromium test](https://github.com/gwijinet/lendloop/actions/runs/49748461564) also passed using disposable Convex and n8n services. Live Clerk login, hosted Convex and the real daily schedule still require connected testing.
