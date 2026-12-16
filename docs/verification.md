# LendLoop 7.1 RC2 verification

16 December 2026 · Node 24 · Local release candidate

The full npm run verify command passed TypeScript, 40 Vitest tests across six files, the generated offline demo interaction in jsdom, the Next.js production build and a compiled HTTP smoke test. Missing credentials returned 503 on /api/ready. The homepage showed an unavailable message. Framing restrictions and content type protections were present on both routes.

The separate opt-in integration test passed with a real n8n process and Convex functions in convex-test. Signed receipts reached the owner and borrower, two scheduled runs created exactly one reminder, and a further run after return left the event count unchanged. A deliberately malformed webhook invoked the error workflow. The default test command skips this one test. The daily schedule and bounded retry settings are covered in the default suite.

The local n8n process passed workflow import, an accelerated schedule, signed callbacks against a synthetic HTTP service and a malformed webhook that exercised the error handler. An optional n8n registry lookup failed. No external messages were sent.

Cloud configuration checks correctly reported missing keys and endpoint. A GitHub runner supplied the missing Chromium and Convex executables. Live Clerk login and deployment to Convex Cloud remain unverified.

## Connected browser verification on commit a981583

The [four-session run](https://github.com/gwijinet/lendloop/actions/runs/49748461564) and [clean build](https://github.com/gwijinet/lendloop/actions/runs/49748461439) passed. The browser run used disposable loopback services and locally signed fictional identities. It exercised real Chromium, Convex and n8n.

- Verified access checks, restart persistence, simultaneous approvals and WebSocket updates.
- Booked a three-day loan on mobile, approved it as the owner, reloaded and returned it. Checked the unrelated member could not see that loan.
- Checked the overdue inbox, signed receipts, reminder deduplication, trust inheritance and administrator removal.

To repeat, run Connected browser checks from the Actions tab. No hosted Clerk credentials are needed for this test. The test environment replaces authentication only in a temporary copy.

## Hosted checks on commit 6e65392

- [GitHub Actions build](https://github.com/gwijinet/lendloop/actions/runs/49746440694) passed a clean npm install, 40 standard tests, the standalone demo check, the production build and HTTP checks. The opt-in real n8n test ran separately on the local machine.
- [Docker smoke test](https://github.com/gwijinet/lendloop/actions/runs/49746619112) passed Compose validation, workflow import, signed callbacks, the accelerated schedule and the failure handler using a disposable container. The rejected envelope in the log is the deliberate unsigned input. The receiver was synthetic. This check does not establish connectivity to Convex Cloud.

## Previous 7.0 evidence

Local release check on 15 December 2026 with Node 24, Next.js, Convex local backend and n8n 2.50.12.

| Check | Observed result |
| --- | --- |
| TypeScript and Next production build | Passed |
| Vitest | 32 tests passed in six files |
| Browser demo | Request, approval and admin overview at 320, 390 and 1280 pixels without horizontal overflow |
| Local Convex | Separate test identities, access control, persistent booking across process restart, concurrent approval and WebSocket update passed |
| n8n request workflow | Signed request and approval callbacks updated the participant inbox |
| n8n error workflow | An unsigned test request failed and triggered a successful failure-handler execution after publishing the handler |
| n8n scheduled workflow | Repeated accelerated runs produced one reminder for an overdue borrower. The test returned the loan and completed a further run. |
| Cloud format check | Missing local keys reported without exposing values |

The isolated n8n process logged a failed optional registry lookup for api.n8n.io. The local workflow checks passed. The JavaScript runner executed the workflows. No email or external messaging service was used.

## Deployment checks

The production server started with live mode and no keys. The library stayed closed and the readiness endpoint returned HTTP 503 with only a false flag. An isolated Convex process returned false for missing settings and true for complete fixture settings. No hosted account was involved. The calendar tests cover inclusive dates, disabled ranges and resetting a selection.

## Earlier local browser and container checks (superseded where noted)

Four Chromium contexts used the local Convex database and n8n runtime. The borrower booked three days from a 390-pixel viewport. The lender approved the request, the borrower reloaded the page and the lender recorded a return. Both clients saw signed delivery receipts. A separate borrower retained exactly one overdue reminder and could not see the first loan. The admin marked a lender trusted, verified badge inheritance on a new listing and removed it. These were locally signed fictional identities.

Docker Compose v2.40.3 validated the configuration. The synthetic HTTP service and container test script passed under the local Node and n8n processes. The Docker socket was unavailable and the rootless daemon could not start without newuidmap. At that stage running the image remained open; the later hosted Docker smoke test above passed with a synthetic receiver.

## Remaining checks

Live Clerk sign-in, hosted Convex deployment, connectivity between hosted Convex and n8n, and execution of the real 06:00 UTC schedule remain unverified. Hosted CI and the disposable Docker smoke test passed at the commits linked above; neither proves a live cloud connection. The browser test profiles use locally signed fictional tokens. Follow the connected review guide with disposable cloud accounts before sharing a live deployment. The release evidence applies to the linked commits; subsequent documentation-only changes do not constitute new runtime test results.
