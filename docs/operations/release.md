# Staging, promotion and forward recovery

Track the first v2 launch in the [launch checklist](launch-readiness.md). Record the accepted commit and staging run there before promotion.

Run PowerShell commands from the root of a clean checkout of the integrated candidate. Use the [pinned build tools](../../README.md#run-the-guest-editor) and an authenticated GitHub CLI. The [environment map](../../config/environments.json) names the target Worker, Neon project and branch. Staging is `br-silent-shadow-bdllvhiu`. Production is `br-odd-meadow-bdct06hu`. Both are in `cold-union-61997334`. The named project actually runs PostgreSQL 19 in AWS Ohio. The local disposable integration database runs PostgreSQL 18.

## Build and deploy staging

Push the integrated commit on `main` and identify its successful **V2 checks** run. The release scripts reject modified release bytes and a different commit. A release directory must be new when packing. The [runtime guide](../runtime.md) explains how the browser loads PixiJS. Keep historical comparison files out of release packages.

```powershell
$sha = git rev-parse HEAD
$ci = gh run list --workflow checks.yml --branch main --commit $sha --status success --limit 1 --json databaseId --jq '.[0].databaseId'
if (!$ci) { throw 'A successful check run for this commit is required' }
gh workflow run staging.yml --ref main -f checks_run=$ci -f scope=full
gh run list --workflow staging.yml --branch main --limit 5
```

Set `$stagingRun` to the numeric ID of the run dispatched for that input. Run `gh run watch $stagingRun --exit-status`. Use the [evidence procedure](release-evidence.md) to compare downloads with your independent local package. The commands below are for inspecting a hosted release in a checkout without a `release/` directory. Keep the receipt with the manifest and the acceptance evidence. The release manifest SHA-256 identifies the exact set of per-file digests.

While the hosted Neon bindings are being prepared, `gh workflow run staging.yml --ref main -f checks_run=$ci -f scope=edge-only` deploys the shell, preview and Worker from those same artifacts. Its `edge-only-deployment-receipt` documents the public endpoints. Production promotion requires the subsequent full staging deployment and its `deployment-receipt`.

```powershell
gh run download $stagingRun -n deployment-receipt -D .local/staging-receipt
gh run download $stagingRun -n playground-release -D release
node scripts/release/verify.mjs
Get-FileHash release/manifest.json
curl.exe --fail https://staging.pixiplayground.com/environment.json
```

The job uses `NEON_API_KEY` and `CLOUDFLARE_API_TOKEN` from the GitHub environment. It supplies the separate zone-only `CF_PURGE_TOKEN` to the Function. The Worker receives the storage reader in its own secret bindings. The Function receives the restricted pooled database URL and branch storage bindings. The direct migration login owns the v2 schema. Runtime and migration DB roles are `pixi_app` and `pixi_migrate` with independent passwords on each branch. Create these on the intended branch before deployment. Populate and sync the operator profiles for local consumers using the [vault procedure](operator-secrets.md).

Configure the environment variables `NEON_PROJECT_ID`, `NEON_BRANCH_ID`, `CLOUDFLARE_ACCOUNT_ID`, `CF_ZONE_ID`, `APP_ORIGIN`, `MEDIA_ORIGIN`, `ALTERNATE_ORIGIN`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `SNAPSHOT_BUCKET`, `MEDIA_BUCKET`, `NEON_AUTH_BASE_URL`, `AUTH_ISSUER`, `AUTH_JWKS_URL`, `AUTH_ALGORITHM` and the issuer's `AUTH_AUDIENCE` if issued. The deployment verifies DB endpoint membership, TLS, app origin and storage endpoint against the live target. Branch-scoped storage credentials and a project-scoped Neon deployment key grant different capabilities. Restrict GitHub staging to `main`. The staging deploy and purge credentials created December 10 expire January 9, 2027 at 23:59:59 UTC.

The staging GitHub OAuth app's exact redirect URI is `https://ep-broad-wildflower-bderrqs9.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth/callback/github`. Keep wildcard matching disabled. The registered URL must include `/callback/github` after the Auth base path. This callback completed the attended staging save on December 11, 2026.

## Acceptance

Run the [attended harness](../../api/acceptance/README.md) once for a deployed candidate. Its positive controls establish that the Function-log and SQL observers can detect a real API read. Retain the signed-out MISS/HIT results, ETags, origin reads, SQL counters, ownership denials, attachment reads, save replacement, visibility transitions and cleanup outcomes. Watch for quota, capacity, cold start and origin errors. Compare the resulting host receipts with the candidate SHA.

Run the same browser checks against the deployed app with `SMOKE_ORIGIN=https://staging.pixiplayground.com`. For phone acceptance, connect the Pixel by USB, unlock it, approve debugging and open Chrome. The physical test reads a saved two-file starter and operates in a fresh browser context.

```powershell
adb devices -l
node scripts/release/phone.mjs $sha SyntheticOwnerV2 'Wi-Fi (record the actual connection)'
```

Keep the individual cold, warm and edit measurements from the resulting `.local/phone-*.json`. Browser viewport tests have separate receipts.

Use the [release evidence procedure](release-evidence.md) to collect the hosted artifacts, compare all three release copies and generate the candidate handoff.

## Production promotion

The owner schedules this operation after reviewing staging, phone and migration evidence. Configure the GitHub `production` environment with required reviewers and restrict it to protected `v2.*` tags. Apply a tag ruleset before issuing the release tag. Supply the production branch's verified bindings and GitHub OAuth registration. Trust the candidate and canonical origins for pre-cutover and public sign-in. Keep `PUBLIC_ROUTING_ENABLED` and `PUBLIC_WRITES_ENABLED` false at the first promotion. Set `APPROVED_SMOKE_SUBJECT` only for the verified production identity of the owner. Inspect current v1 routing and save the live DNS record names, values, proxy flags and TTLs before making changes.

```powershell
# Set these only after the owner has selected the candidate and its matching full staging run.
$sha = Read-Host 'Approved 40-character candidate SHA'
$stagingRun = Read-Host 'Approved full staging run ID'
if ($sha -cnotmatch '^[a-f0-9]{40}$' -or $stagingRun -notmatch '^[0-9]+$') { throw 'Invalid release selection' }
if ((Get-Content -Raw release/manifest.json | ConvertFrom-Json).commit -ne $sha) { throw 'Candidate manifest mismatch' }
node scripts/release/verify.mjs
if ($LASTEXITCODE) { throw 'Candidate verification failed' }
if ((git rev-parse HEAD) -ne $sha -or (git status --porcelain)) { throw 'Check out the clean accepted candidate' }
$tag = 'v2.0.0'
git tag -s $tag $sha -m "Promote tested Pixi Playground candidate"
git push origin "refs/tags/$tag"
gh workflow run production.yml --ref $tag -f staging_run=$stagingRun
gh run list --workflow production.yml --limit 5
```

Approve the protected environment job for the selected tag. The workflow checks tag/manifest equality, the successful source staging run and ancestry on main. It promotes the same bytes with production bindings. The initial Worker deployment uses `candidate.pixiplayground.com` and `candidate-media.pixiplayground.com`. The production Function closes writes to the general public during verification. After the first full production deployment, [refresh the production item and sync the endpoint profile](operator-secrets.md#refresh-branch-credentials) to record the active Function URL. Confirm the target tables and publication prefixes are empty. Defer signed-in checks until the import finishes, since opening the library can create an account.

Freeze and drain the v1 `POST /api/playground` and `PUT /api/playground/:slug` routes, including direct origin access. Keep v1 reads available. Use the [frozen import and reconciliation procedure](../../migration/README.md#production-freeze-and-recovery) against a fresh export, record its checksum and verify a restore. The owner deferred independent backup copies for this launch. Preserve the export and v1 database. Compare all records and both gallery visibility counts. Recheck the two legacy hosts, direct public and unlisted links, OAuth and disposable save/fork/upload/delete against production before the DNS switch.

For the first smoke sign-in, leave both public gates closed and the smoke exception unset. After import, have the owner sign in on the candidate. The app should refuse gated operations until the exception is configured. Verify the production Auth subject against the owner's linked GitHub identity. The owner may test manually and has authorized automated checks using that session. Scope mutations and cleanup to disposable test playgrounds and uploads. Keep the account and other content intact. Use the subject, never a GitHub handle, token or staging ID. Set `APPROVED_SMOKE_SUBJECT` in GitHub's production environment using secure input, rerun the same protected promotion and verify the exception is limited to that subject. Test [media via the candidate host](#pre-dns-media-check) before the switch. After routed testing, remove the secret, redeploy and verify the exception is gone. Leave public writes closed until approved.

Only at the agreed cutover, bind the approved public domains and coordinate replacement of any conflicting v1 DNS records in the Cloudflare zone. Preserve the exact previous records in the cutover receipt. The public origins are `www.pixiplayground.com`, `pixiplayground.com` and `media.pixiplayground.com`. The alternate redirects to www. Open writes after the owner verifies TLS, legacy redirects and production smoke writes. These commands are separate approvals and redeploy the already tested artifacts.

```powershell
gh variable set PUBLIC_ROUTING_ENABLED --env production --body true
gh workflow run production.yml --ref $tag -f staging_run=$stagingRun
# After the routed smoke and owner approval to accept real v2 writes:
gh variable set PUBLIC_WRITES_ENABLED --env production --body true
gh workflow run production.yml --ref $tag -f staging_run=$stagingRun
```

## Pre-DNS media check

Uploads always return canonical `https://media.pixiplayground.com/v1/…` URLs. Before public DNS changes, use the following helper in the disposable Playwright smoke session. Install it before navigating to the candidate. The browser still sees the canonical URL. Only media reads use the candidate transport. Keep the app session and credentials out of that transport.

```js
// Import request from @playwright/test. Use a fresh browser context with serviceWorkers: 'block'.
async function routeCandidateMedia(context, request) {
    const transport = await request.newContext();
    await context.route('https://media.pixiplayground.com/**', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (!['GET', 'HEAD'].includes(req.method()) || url.search ||
            !/^\/v1\/[A-Za-z0-9_-]{1,160}\.[a-z0-9]+$/.test(url.pathname)) {
            return route.abort();
        }
        const response = await transport.fetch('https://candidate-media.pixiplayground.com' + url.pathname, {
            method: req.method(), maxRedirects: 0
        });
        await route.fulfill({response});
    });
    return transport;
}
```

Use the same helper in a fresh signed-out context. Check the upload response contains the canonical URL. Verify the candidate GET returns the expected bytes and CORS header, HEAD succeeds, the preview renders and the deleted object returns 404. Close each context and dispose its transport. After DNS switches, repeat in a fresh browser **without interception** to verify public DNS, TLS and cache behavior.

## Forward-only recovery

For the v2 launch, allow 90 minutes of read-only operation. Extend it if checks fail and give the owner an updated estimate. Keep v1 read-only from the freeze onward. Leave DNS in its current state while investigating. After routing moves to v2, keep it there.

1. Hold the next launch step. If live writes must pause to protect data, coordinate with the owner and close the public write gate on the active release. Keep reads available wherever possible.
2. Preserve the frozen dump, checksums, target state and failure receipts. Diagnose partial imports before retrying. The importer expects an empty target. Never clear a populated target or overwrite acknowledged changes as part of a retry. Once v2 accepts writes, PostgreSQL is authoritative.
3. Test the repair on staging. For code fixes, promote a newly verified full staging artifact through the protected tag and approval workflow. Apply any required data repair with the owner. Check reconciliation, routing, TLS and the affected owner and public flows again.
4. Remove any temporary smoke exception and verify access. Obtain owner approval to open writes and monitor the repaired paths.

Retain independent copies of accepted release artifacts and checksummed manifests beyond GitHub artifact retention. Droplet retirement is a separate owner action after verifying public DNS, production reads and writes, recoverability of the final export and the owner's decision about independent copies.
