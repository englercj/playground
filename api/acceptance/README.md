# Hosted staging acceptance

Run from the repository root on the operator workstation with the exact integrated main commit already deployed. Install the [workspace dependencies](../../README.md#run-the-guest-editor), set up [operator profiles](../../docs/operations/operator-secrets.md) and install Playwright Chromium with `npx playwright install chromium`. The harness checks the SHA returned by `/environment.json`. It opens one ephemeral Chromium profile, edits the two-file starter and starts GitHub sign-in through Save. The tester completes sign-in and MFA in that browser. A second empty context opens the signed-out link. The receipt contains measurements, status codes, content digests and provider counts. The browser keeps its own session.

## Prepare the branch

Apply the integrated SQL migrations, deploy the Function and Worker, then run the synthetic seed command from the staging release. The fixture URLs use `SyntheticOwnerV2`, `SyntheticUnlistedV2` and `ClaimMeV2`. The database role used by the harness needs its existing application DML grants. Its `pg_stat_statements` view must expose its own normalized statements. The staging Neon API credential needs branch Function and Object Storage log access. The publisher credential needs bucket listing for the guest row/object comparison. Previously submitted synthetic projects are fine if the staging tester has enough slots and an available save allowance.

Run in a quiet staging window. The provider probes bracket the exact-slug reads with two identified SQL-backed searches. They count project statements for the runtime role. Function evidence uses the provider timestamps of those controls and checks both app request records and invocation boundaries. The first control's invocation ends inside that interval, and the second begins inside it. The receipt identifies those two expected boundary records. Object Storage logs are polled for ingestion delay. Other staging traffic can change the result. Object Storage records and the Worker's MISS/HIT headers provide separate evidence. Missing provider access or missing positive controls leave the receipt incomplete. Inspect the indicated section, restore the needed observer and repeat with a new receipt path.

```powershell
$env:AWS_REGION = 'us-east-2'
$sha = git rev-parse HEAD
$receipt = Join-Path $env:LOCALAPPDATA "PixiPlayground/acceptance/staging-$sha-$([DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')).json"
& ./scripts/operator-secrets.ps1 -Action Run -Profile @('database-staging','neon-project','neon-staging','storage-staging') -Command node -ArgumentList @('api/acceptance/staging.mjs',$sha,$receipt)
```

Keep the receipt outside the checkout and include it in the [release evidence](../../docs/operations/release-evidence.md). The tester has ten minutes for the attended sign-in.

## Synthetic writes

The run verifies the owner's explicit save, visibility changes, fork, upload, deletion and denied actions on the other fixture owner. It compares the parent bytes before and after the fork. It changes the signed-in account's staging library temporarily to check the exact 200-project and 50 MiB boundaries, a competing save, and the 60th and 61st hourly saves. Capacity fixtures are unlisted, generated for this run and removed after the check. Real account contents always count toward capacity. Save-rate fixtures use a distinct timestamp and are removed after the check. Ordinary accepted test saves consume the ordinary rolling allowance.

The same capacity and save-rate fixture logic runs against PostgreSQL in the local integration suite. Run `npm run build -w shared -w api`, `npm test -w api` and `npm run test:integration -w api` with `TEST_DATABASE_URL` pointing at a disposable loopback Postgres server. The integration suite creates an isolated schema and restricted role per case and removes them on exit.

## Write gate for production

The production Function starts in read-only mode when `APP_ORIGIN=https://www.pixiplayground.com`. The protected operator job may bind `APPROVED_SMOKE_SUBJECT` to the verified subject of the disposable production smoke account for pre-cutover writes. After owner approval the separate cutover sets `PUBLIC_WRITES_ENABLED=true`. Closing the gate and redeploying pauses new cloud writes while preserving committed records. Public object reads continue during the freeze.
