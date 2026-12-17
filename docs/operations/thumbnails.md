# Gallery thumbnail backfill

Use this after cutover in small batches on the operator workstation. Keep it outside the migration freeze. Staging and production use the same [capture script](../../scripts/operator/capture-thumbnails.mjs), Preview class and sandbox runner. Work from a clean checkout of the deployed commit with the [pinned toolchain](../../README.md#run-the-guest-editor), desktop Chrome and the [encrypted cache](operator-secrets.md). Run from the repository root in PowerShell 7.

```powershell
npm ci --ignore-scripts
npm run build
$target = 'staging'
$dir = ".local/evidence/$target-thumbnails-001"
node scripts/operator/capture-thumbnails.mjs $target $dir
```

For the authorized post-launch production run set `$target = 'production'` before assigning `$dir`. Capture does public reads without operator profiles. Four Discover pages make a batch. It skips owned playgrounds and existing thumbnails. Each new sandbox runs the classic document in a 1280 × 720 viewport unless configured otherwise. Chrome renders the primary canvas at its natural proportions. The tool downsamples the composited frame to a 640 × 360 PNG, including static WebGL scenes.

Capture uses the deployed app origin and preview content security policy. Chrome loads public HTTPS scripts, textures, fonts, media and data with its normal certificate and cross-origin checks. External hosts can see the workstation's public IP address. Each playground gets a fresh browser context with no site session. Never run capture through the secrets wrapper.

The [capture proxy](../../scripts/operator/thumbnail-network.mjs) connects only to public IPv4 addresses on port 443 and checks each new connection, including redirected destinations. The browser route permits GET, HEAD and OPTIONS. WebSockets, downloads and service workers are disabled. The runner limits each playground to 160 intercepted requests and a 30-second browser context. Private resources, other ports, IPv6-only sites, missing dependencies, blank frames, oversized images and timeouts can leave placeholders.

When the deployed tag predates a capture-tool fix, build both checkouts with the pinned toolchain. Run the updated capture script by absolute path from the clean **deployed** checkout so it builds the tagged Preview class, loads the tagged runner and records the live release. First verify that the branch configuration and built accounting helper match the deployed checkout. Record the tool revision separately. Check, publish and verify with the deployed checkout's own scripts.

Review the PNGs and `batch.json` in the batch directory. Rerun the same capture command to retry missing images. To regenerate the original **staging** trial, use a fresh directory and append `--replace-trial <path-to-cohort.json>` to the capture command. This mode is staging-only and requires the original document and image digests for replacements. Keep prior trial receipts and previous immutable media for verification.

## Publish and verify

```powershell
$ops = './scripts/operator-secrets.ps1'
$profiles = @("database-$target","storage-$target")
$argsForBatch = @('scripts/operator/publish-thumbnails.mjs',$target,$dir)
& $ops -Action Run -Profile $profiles -Command node -ArgumentList ($argsForBatch + '--check')
```

Review `checked.json`. The [publisher](../../scripts/operator/publish-thumbnails.mjs) checks the live release, branch-specific hosts, role, public import, ownership, previous image, timestamp and document hash. It rechecks under a row lock and changes only the thumbnail reference. It reads back new objects and refreshes snapshots and the first feed when affected. If interrupted, repeat publication from the same batch to repair publication of matching rows. No new capture is necessary.

```powershell
& $ops -Action Run -Profile $profiles -Command node -ArgumentList ($argsForBatch + "--publish-$target")
Start-Sleep -Seconds 65
node scripts/operator/verify-thumbnails.mjs $dir
```

The pause allows the one-minute edge cache to expire. [Verification](../../scripts/operator/verify-thumbnails.mjs) reads the public gallery, snapshots and media, checking image dimensions and hashes. Review concurrent changes before retrying discrepancies. Keep the local receipts. Sum bytes and image counts from each batch's `verified.json`. Stop when `nextCursor` is null. Otherwise use a new directory and then repeat publication and verification.

```powershell
$previous = Join-Path $dir 'batch.json'
$dir = ".local/evidence/$target-thumbnails-002"
node scripts/operator/capture-thumbnails.mjs $target $dir --after $previous
```
