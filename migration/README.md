# Frozen v1 import

See [v1 compatibility](compatibility.md) for record mappings, old URLs and claim behavior. Run commands from the repository root with the [pinned Node toolchain](../README.md#run-the-guest-editor), PowerShell 7.3 or later and Docker. The fixture run creates empty PostgreSQL and MySQL databases on randomly allocated loopback ports. Both containers and their anonymous data volumes expire at the end.

```powershell
npm ci --ignore-scripts
npm run build
npm run test -w migration
./migration/test/integration.ps1
```

## Restricted workstation rehearsal

Keep the plain MySQL dump, its independent SHA-256 and all per-record evidence in an operator-only directory outside the checkout. The script writes a new report directory beside the SQL file. With the existing rehearsal backup, supply the values from its backup receipt. The December 10 reference dump was 161,131,320 bytes with SHA-256 `21b2b503dabba5bdac8d5cc78afdc5a42b8a3345c76cd89f00ce3dea81aceca4`. A final freeze requires a new backup and digest.

```powershell
$dump = (Resolve-Path -LiteralPath (Read-Host 'Path to the restricted rehearsal SQL file')).Path
$dumpSha = Read-Host 'SHA-256 from the independent backup receipt'
./migration/rehearse.ps1 -DumpPath $dump -DumpSha256 $dumpSha
```

With the candidate's verified artifacts extracted to `release/`, repeat the command with `-ReleaseCandidate` to exercise the exact published importer, SQL and API projections against fresh local databases. The receipt identifies those components by SHA-256.

The script verifies the file, mounts it read-only and restores it using the pinned MySQL 8 client in binary mode. It opens a repeatable, read-only transaction in UTC. PostgreSQL receives primary-key batches of 100 rows. Documents, original IDs, raw and UTF-8 digests, metadata and tag assignments commit together per batch. An ambiguous visibility becomes unlisted. MySQL performs its own `latin1` to `utf8mb4` conversion before the digest comparison. File content stays byte-for-byte identical to this decoded text.

The displayed private run directory contains the following evidence.

| File | Evidence |
| --- | --- |
| `run.json` | Worktree revision and dirty status, pinned database image digests, checksum, elapsed time including startup and restore |
| `inventory.json` | DDL, source counts, time zone, collation, size percentiles, selectors, external origins, exceptional joins, ambiguous fields, collisions and multi-script IDs |
| `receipt.json` | Target counts and sizes, migration digest, per-stage wall time, matching source/target aggregate digests, snapshot and feed bytes, runtime classes |
| `decisions.json` | Lookup by v1 ID for every import and skip, including selector, input fingerprint, hashes, visibility, script count, reason and selected build where applicable |
| `reconciliation.ndjson` | One line per retained primary key with raw, converted and read-back hashes, expected and actual record digests and published object digest |
| `objects/` | Full synthetic or real corpus of published snapshots plus the first public page, using the API's disk store on local rehearsals |

Each source ID must have either an explicit exclusion or one target row and exact-case slug, null owner, title, description, visibility, creation/update timestamps, ordered script IDs and URLs, tag names and document. Every ledger ID must match a source ID. The importer reads each published object back, compares bytes to the actual API snapshot projection, then walks every public query page using the API cursor. It checks every public ID appears exactly once and excludes every unlisted ID. All raw files and per-record reports remain on the workstation.

Compare counts with the actual input. The [launch checklist](../docs/operations/launch-readiness.md) records the reference rehearsal. Record startup, restore, import, publication and verification time separately. Measure hosted transfer with synthetic data before scheduling a production window.

## Reusable migration decisions

The importer maintains `pixi-v1-decisions.json` beside the private dump. Keep this file with the export when moving to another restricted workstation or place it beside the next dump. Each run also writes the current table to its own `decisions.json`. A local rehearsal populates the lookup before staging. The hosted staging and production importers run on that same workstation. No private rows enter Git, CI or deployment packages.

The [decision code](src/decisions.mjs) looks up the MySQL ID and checks a fingerprint of source hashes, metadata, timestamp, selector and relations. Unchanged inputs reuse their decision. New or edited rows are evaluated once. Changing the policy revision, starter digests or release catalogs invalidates prior decisions. A corrupt table stops the run. Restore a verified copy or move the damaged file aside to rebuild. The receipt records the lookup digest, reuse count, skipped totals and selected versions. Preserve the run-specific copy as evidence. Check that retained plus skipped matches the inventory and account for skipped scripts separately.

Skip every exact `e` selector. Also skip byte-identical [v1 starters](legacy-starters.json) only when public with live updates enabled and no substantive title, author, description, revisions, scripts, tags, stars or editorial flags. Starter keys are SHA-256 hashes of the decoded `getDefaultPlayground` template in the listed v1 commits. A skipped slug has no v2 snapshot or redirect target. No v1 records are deleted.

Also exclude the 84 reviewed public copies of starter `b261164` with malformed runtime selectors. [Reviewed exclusions](legacy-reviewed-skips.json) contains only sorted SHA-256 keys derived from `pixi-v1-reviewed-skip:` followed by the private input fingerprint. A change to any input invalidates that match. The importer records these skips separately as `reviewed-starter`. A malformed selector alone does not qualify.

For `master`, `Master` and `release`, use the highest stable version available at the last UTC edit. The [release calendar](legacy-releases.json) contains npm publication times from the `time` field of [the PixiJS registry entry](https://registry.npmjs.org/pixi.js), restricted to verified jsDelivr builds. The rules narrow the range for async initialization and v8 APIs, v4 namespaces, v5–6 loaders, v7+ assets and pre-v8 APIs. If the date predates all compatible releases, choose the earliest compatible one. Source matching is approximate and can match comments. These aliases never recorded a historical build. Compare `rows[id].selector`, `target`, `reason` and `audit` when reviewing a result. An exact CDN match refers to the selected build, not a proven historical version.

## Legacy playback

The v1 Sequelize read joins external scripts without an order clause. The import uses ascending `external_js.id`, records original IDs and ordinals, and collects the observed legacy join order for a sample of multi-script projects. The editor sees a concrete semver for mapped aliases. Other selectors remain unchanged. Unresolvable relative selectors open with a diagnostic. Custom URLs and ordered dependencies remain external. The frozen dump supplies no historical binary for a moving URL.

The public distribution for migrated Pixi releases is jsDelivr. The original bytes in the private comparison cache are for v1 playback only. Never include these files in a deployment. The importer uses `legacy-pins.json` to identify the original build, `legacy-cdn.json` for the exact jsDelivr version and file, and `legacy-changes.json` for substitutions or missing builds. Keep the original selector in the private decision table. An unavailable version has no selected script. Custom HTTPS URLs load automatically inside the sandbox, subject to browser cross-origin rules.

Audit individual differences locally in `reconciliation.ndjson` by source `id` and `playback`. For `cdnChanged`, compare `runtime.originalSha256` with `runtime.artifact.sha256` and inspect `runtime.difference`. For `cdnUnavailable`, the original digest can also be absent. The receipt groups outcomes. A byte difference alone says nothing about whether a playground still runs.

Use the existing `release/v1.x` checkout at `fda63c9a6c9441d8fe8f1b405b1f39814c769d38`. To get a separate copy when none exists, run `git clone --branch release/v1.x --single-branch (git remote get-url origin) ../playground-v1` from the v2 checkout. The harness verifies the revision.

Supply the private directory of original JS files named by SHA-256. If the original cache is unavailable, see the capture procedure below. A changed upstream file may prevent reproducing the recorded digest.

```powershell
# Live integrity check of the public mappings after the workspace build.
node migration/src/legacy-artifacts.mjs verify
$archive = (Resolve-Path -LiteralPath (Read-Host 'Historical JS cache directory')).Path
$v1 = (Resolve-Path -LiteralPath (Read-Host 'V1 checkout directory')).Path
$runDir = (Resolve-Path -LiteralPath (Read-Host 'Restricted local report directory')).Path
$env:PLAYWRIGHT_CHANNEL = 'chrome'
node migration/test/replay.mjs $v1 $archive (Join-Path $runDir 'playback') $runDir
```

Omit the final argument for synthetic-only comparisons. The harness compiles the unmodified v1 results entry from commit `fda63c9` and opens its loader and the built v2 runner in fresh scripts-only frames. Browser requests are intercepted locally, including each allowed fixture dependency. Synthetic coverage includes v4, v5 with ordered scripts, phone-sized v6, the observed floating release, a large Unicode custom-runtime playground, missing resources and an unresolved selector with both Pixi-dependent and native-canvas code. With a restricted run directory, it also selects straight-line archived drawing examples and compares decoded screenshot pixels after two consecutive stable, nonblank captures. Private screenshots stay beside the rehearsal. These timings cover local runner playback.

To inventory historical official URLs against a later frozen backup, run `node migration/src/legacy-artifacts.mjs capture <private-inventory.json> <private-cache-directory>`. Only validated first-party Pixi distribution URLs can be requested. Inspect new pins and unavailable artifacts. Record new mapping decisions in a candidate before scheduling cutover. Never substitute another release or add a fallback host.

## Hosted staging rehearsal

This replaces all prior staging data and users. Obtain owner approval for the reset and for serving real v1 content on the reachable staging site. The staging Worker discourages indexing. Anyone with an unlisted link can still read it. Preserve v1 writes during practice. Never send the dump, per-record evidence or credentials to GitHub.

1. Verify all five live source tables use InnoDB. Export over TLS with `mysqldump --single-transaction --quick --skip-lock-tables --default-character-set=binary --no-tablespaces --set-gtid-purged=OFF --hex-blob`. Record the SHA-256, timestamp and size outside the repository. Restore and check the inventory locally first. Binary mode preserves the original latin1 source bytes so the importer can compare both the raw and converted digests.
2. Before the first reset, provision the [scoped database logins](../docs/operations/operator-secrets.md#branch-logins) on the empty parent. Configure the shared GitHub App with both exact Neon callback URLs. Keep the production and staging trusted origins separate. Set the GitHub staging variable `STAGING_DATA_MODE=migration` so a full deploy skips fixtures.
3. Use PowerShell 7.3+ in a fresh checkout at the current successful main commit, with Docker, GitHub CLI, 1Password integration and the encrypted `neon-project` profile available. Keep the private export outside the checkout. Plan for staging downtime during import. This command replaces staging data and users. It reports and stops on unexpected Auth users or active owned playgrounds. If the owner approves discarding them, pass the exact reviewed counts as `-ExpectedStagingUsers` and `-ExpectedOwnedPlaygrounds`. They default to zero.

```powershell
npm ci --ignore-scripts
./scripts/reset-staging.ps1 -ReplaceStaging -ChecksRun $checksRun -DumpPath $snapshotPath -DumpSha256 $snapshotSha256
```

The script verifies the dump, clean checkout and hosted package, checks the empty production parent and resets only its staging child. It removes copied trusted origins, retires matching signing key IDs only in the empty child, checks for distinct public keys and keeps the GitHub provider. It rotates the child database passwords, including inherited owner and legacy role copies, and provisions branch-specific storage credentials. It clears staging snapshot and media objects, imports, reconciles, dispatches the full staging workflow and refreshes the staging vault item and encrypted cache.

If setup stopped **before schema creation**, inspect the empty child and run with `-ResumeEmptyStaging` in the same checkout to retry setup without another reset. If reconciliation failed, inspect the private ledger and resolve the failure before another approved replacement. If the post-import metadata check failed after a complete import, compare the private ledger and run receipt, recheck that production is still empty with unchanged trusted origins, and verify the staging counts before dispatching the same full staging workflow. If deployment alone failed, rerun the staging job for the verified package. If the vault step failed, use the [login refresh](../docs/operations/operator-secrets.md#branch-logins) without repeating the import. Check the provider redirect and perform an attended sign-in. Purge only affected staging URLs or wait for cache expiry.

The staging and cutover modes share the import, storage publication, readback and reconciliation code. Each requires its own direct migration role, branch, database host and storage endpoint. Check the private receipt for the actual counts, aggregate digests, timing and visibility totals. After deployment check the default feed, pagination, search, both legacy URL forms, unlisted reads and browser rendering. Staging changes never flow back to v1 or production. Keep fixture-based suites on local synthetic data until staging is explicitly restored to fixture mode.

## Production freeze and rollback

Schedule the freeze with the owner after candidate acceptance. The operator drains v1 writes, leaves v1 readable and creates a fresh, consistent final MySQL export with its checksum. Restore-test that export before accepting the migration. The owner [deferred additional independent backup copies](../docs/operations/launch-readiness.md#2-prepare-production) for this launch. Keep the export and original database intact during verification. Use the staged artifact manifest identified by its integrated commit. Keep public production writes closed until the pre-DNS smoke tests finish. The [release runbook](../docs/operations/release.md#production-promotion) defines the gates.

Use the workstation checkout at the manifest commit with its verified release extracted to `release/` and dependencies installed from the lockfile. The production process expects `NEON_PROJECT_ID`, `NEON_BRANCH_ID`, `NEON_API_KEY`, `APP_ORIGIN`, `MIGRATION_DATABASE_URL` (direct, `sslmode=verify-full`), `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `SNAPSHOT_BUCKET`. The [production cache profiles](../docs/operations/operator-secrets.md#refresh-branch-credentials) for this command are `neon-project,neon-production,migration-production,storage-production`. Supply the production `APP_ORIGIN` and `AWS_REGION` from the deployment configuration. Use a branch-scoped credential with snapshot list/read/write access. The CLI verifies the DB hostname and S3 endpoint against the production branch before opening the target. The target application tables and snapshot/feed prefixes must be empty.

```powershell
node scripts/release/verify.mjs
# Supply the FINAL backup path and its independently recorded SHA-256 here.
./migration/rehearse.ps1 -ProductionCutover -DumpPath $finalBackupPath -DumpSha256 $finalBackupSha256
```

This command restores the final SQL locally and runs the published `release/migration/dist/import.mjs cutover`. It writes fixed snapshot and feed keys directly to the verified production bucket before public routing, verifies each S3 GET and enumerates all keys. Use the resulting receipt for the final counts and actual production duration. Then run the agreed pre-DNS checks for both legacy hosts, public and unlisted reads, OAuth and disposable account save/fork/upload/delete. The owner switches DNS only after these pass and the backup is recoverable.

If a check fails before the first real v2 write, keep DNS on v1 and preserve the failed target and its receipt for diagnosis. The owner can reopen v1 writes and reschedule. Rebuild an empty target and empty private object prefixes for the next attempt using a fresh frozen dump. Once v2 accepts user writes, keep PostgreSQL authoritative. Preserve acknowledged writes and [repair forward on the first launch](../docs/operations/release.md#rollback). The owner coordinates retirement of the old droplets after verifying normal public routing, confirming the export is recoverable and reviewing the backup decision again.
