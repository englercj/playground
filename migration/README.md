# Frozen v1 import

Run commands from the repository root with the pinned Node toolchain, PowerShell 7.3 or later and Docker. The fixture run creates empty PostgreSQL and MySQL databases on randomly allocated loopback ports. Both containers and their anonymous data volumes expire at the end.

```powershell
npm ci --ignore-scripts
npm run build
npm run test -w migration
./migration/test/integration.ps1
```

## Restricted workstation rehearsal

The SQL and private receipts belong in the operator-only directory described in the [migration guide](../docs/planning/migration.md#local-rehearsal-input). In an ordinary operator PowerShell session, run the following.

```powershell
$dump = Join-Path $env:LOCALAPPDATA 'PixiPlayground/rehearsal/pixi-v1-rehearsal-20261210T185043Z.sql'
$sha = '21b2b503dabba5bdac8d5cc78afdc5a42b8a3345c76cd89f00ce3dea81aceca4'
./migration/rehearse.ps1 -DumpPath $dump -DumpSha256 $sha
```

With the candidate's verified artifacts extracted to `release/`, repeat the command with `-ReleaseCandidate` to exercise the exact published importer, SQL and API projections against fresh local databases. The receipt identifies those components by SHA-256.

The script verifies the file, mounts it read-only and restores it using the pinned MySQL 8 client in binary mode. It opens a repeatable, read-only transaction in UTC. PostgreSQL receives primary-key batches of 100 rows. Documents, original IDs, raw and UTF-8 digests, metadata and tag assignments commit together per batch. An ambiguous visibility becomes unlisted. MySQL performs its own `latin1` to `utf8mb4` conversion before the digest comparison. File content stays byte-for-byte identical to this decoded text.

The displayed private run directory contains the following evidence.

| File | Evidence |
| --- | --- |
| `run.json` | Worktree revision and dirty status, pinned database image digests, checksum, elapsed time including startup and restore |
| `inventory.json` | DDL, source counts, time zone, collation, size percentiles, selectors, external origins, exceptional joins, ambiguous fields, collisions and multi-script IDs |
| `receipt.json` | Target counts and sizes, migration digest, per-stage wall time, matching source/target aggregate digests, snapshot and feed bytes, runtime classes |
| `reconciliation.ndjson` | One line per old primary key with raw, converted and read-back hashes, expected and actual record digests and published object digest |
| `objects/` | Full synthetic or real corpus of published snapshots plus the first public page, using the API's disk store on local rehearsals |

Each source ID must find its one target row and exact-case slug, null owner, title, description, visibility, creation/update timestamps, ordered script IDs and URLs, tag names and document. Every ledger ID must match a source ID. The importer reads each published object back, compares bytes to the actual API snapshot projection, then walks every public query page using the API cursor. It checks every public ID appears exactly once and excludes every unlisted ID. All raw files and per-record reports remain on the workstation.

### December 10 workstation results

The integrated importer at `507828e1deef5ee1422dae140444cb69b1d0a919` restored the 161,131,320-byte rehearsal SQL into MySQL 8.0.46 and imported it to PostgreSQL 18.6 with UTF-8 conversion in UTC. The shared worktree had concurrent changes in other components. The importer bundle was `ddf5c884dd247149257f701e03825ec09eedbc9d854f9209ca97da0686468a2a`, and schema `001-initial.sql` was `1bae5c306200aa8091a3b92793b04b0915e360948e1b49cf2c1a426d408b3507`.

| Measurement | Result |
| --- | --- |
| Projects and relations | 17,676 projects, 17,352 public, 324 unlisted, 1,983 external scripts, zero tags or tag joins. All owners null. All IDs matched in both directions. |
| Source preservation | 78,990,732 original bytes, 79,003,657 UTF-8 bytes. 226 encoding changes, 34 oversized sources, maximum 1,020,449 bytes. Source and target aggregate UTF-8 SHA-256 both `4e7181bcc86922ed90ab924713c35dd7fe789bbdfcc7e53820cb479c0d560dcb`. |
| Order and exceptions | 420 multi-script projects, 20 sampled v1 joins in ascending external ID order. Zero case collisions, ambiguous visibility, inconsistent timestamps, orphan scripts, orphan tags, or duplicate tag joins. |
| Publication | 17,676 verified JSON snapshot objects totaling 92,071,423 bytes. Feed 6,412 bytes. All 723 public result pages checked with zero unlisted leaks. PostgreSQL database size 88,528,575 bytes. |
| Playback inventory | 7,867 projects with a mirrored runtime, 9,108 unresolved relative selectors, 694 external HTTPS runtimes and 7 mixed-content runtimes. These are preservation classifications. Browser replay covered representative examples. |
| Local duration | 41.143 seconds including 18.152 seconds of container startup and restore. Import took 3.614 seconds, reconciliation and snapshot publication took 14.701 seconds, and the rest covered inventory, public paging and checks. Hosted transfer, the final freeze and production acceptance need their own timings. |

Restricted evidence is under `%LOCALAPPDATA%\PixiPlayground\rehearsal\v2-6ffdc4c69db04a7bb0c8edbdfad0a927`. Its `receipt.json` SHA-256 is `c08ff45249ed00a2ce062602312bafb7f342aacad5b507f9a9ddd66601bbf2c6` and `reconciliation.ndjson` SHA-256 is `394d1d3a785485609a94cf0f777c482ce0eb52a273a242487bf84a4c19edaf1b`. Local Chrome 158.0.8127.108 matched the v1 and v2 runners on nine synthetic cases and two archived drawing examples from v4 and v5. The decoded pixels matched for each rendered case. Both loaders produced no canvas in the Pixi-dependent unresolved-runtime case. The independent native-canvas case still rendered with that same unresolved selector. See `published-playback/playback.json`, SHA-256 `a9e23dbf26a77ebfc6186706d37aaa62744b783add08a8b0b2a16c7d9a5d7f80`.

## Legacy playback

The v1 Sequelize read joins external scripts without an order clause. The import uses ascending `external_js.id`, records original IDs and ordinals, and collects the observed legacy join order for a sample of multi-script projects. Snapshot metadata retains the exact selector. Unresolvable relative selectors open with a diagnostic. Custom URLs and ordered dependencies remain external. The frozen dump supplies no historical binary for a moving URL.

The public distribution for migrated Pixi releases is jsDelivr. The original bytes in the private comparison cache are for v1 playback only. Never include these files in a deployment. The importer uses `legacy-pins.json` to identify the original build, `legacy-cdn.json` for the exact jsDelivr version and file, and `legacy-changes.json` for substitutions or missing builds. Keep the original selector. An unavailable version has no selected script. Custom HTTPS URLs load automatically inside the sandbox, subject to browser cross-origin rules.

Audit individual differences locally in `reconciliation.ndjson` by source `id` and `playback`. For `cdnChanged`, compare `runtime.originalSha256` with `runtime.artifact.sha256` and inspect `runtime.difference`. For `cdnUnavailable`, the original digest can also be absent. The receipt groups outcomes. A byte difference alone says nothing about whether a playground still runs.

```powershell
# Live integrity check of the public mappings after the workspace build.
node migration/src/legacy-artifacts.mjs verify
# Private cache of historical originals keyed by SHA-256, populated by capture below.
$archive = Join-Path $env:LOCALAPPDATA 'PixiPlayground/rehearsal/originals'
$v1 = 'C:/Users/engle/source/repos/.worktrees/playground_v1'
$env:PLAYWRIGHT_CHANNEL = 'chrome'
# Set $runDir to the exact private directory printed by rehearse.ps1.
node migration/test/replay.mjs $v1 $archive (Join-Path $runDir 'playback') $runDir
```

Omit the final argument for synthetic-only comparisons. The harness compiles the unmodified v1 results entry from commit `fda63c9` and opens its loader and the built v2 runner in fresh scripts-only frames. Browser requests are intercepted locally, including each allowed fixture dependency. Synthetic coverage includes v4, v5 with ordered scripts, phone-sized v6, the observed floating release, a large Unicode custom-runtime playground, missing resources and an unresolved selector with both Pixi-dependent and native-canvas code. With a restricted run directory, it also selects straight-line archived drawing examples and compares decoded screenshot pixels after two consecutive stable, nonblank captures. Private screenshots stay beside the rehearsal. These timings cover local runner playback.

To inventory historical official URLs against a later frozen backup, run `node migration/src/legacy-artifacts.mjs capture <private-inventory.json> <private-cache-directory>`. Only validated first-party Pixi distribution URLs can be requested. Inspect new pins and unavailable artifacts. Record new mapping decisions in a candidate before scheduling cutover. Never substitute another release or add a fallback host.

## Production freeze and rollback

Schedule the freeze with the owner after candidate acceptance. The operator drains v1 writes, leaves v1 readable and creates an independent, consistent final MySQL backup with its checksum. Restore-test that final backup and retain it separately from the droplets. Use the staged artifact manifest identified by its integrated commit. Keep public production writes closed until the pre-DNS smoke tests finish. The [project release procedure](../docs/planning/migration.md#rehearsal-and-cutover) defines the gates.

Use the workstation checkout at the manifest commit with its verified release extracted to `release/` and dependencies installed from the lockfile. The production process expects `NEON_PROJECT_ID`, `NEON_BRANCH_ID`, `NEON_API_KEY`, `APP_ORIGIN`, `MIGRATION_DATABASE_URL` (direct, `sslmode=verify-full`), `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `SNAPSHOT_BUCKET`. Supply them to the process through the coordinated production bindings. Use a branch-scoped credential with snapshot list/read/write access. The CLI verifies the DB hostname and S3 endpoint against the production branch before opening the target. The target application tables and snapshot/feed prefixes must be empty.

```powershell
node scripts/release/verify.mjs
# Supply the FINAL backup path and its independently recorded SHA-256 here.
./migration/rehearse.ps1 -ProductionCutover -DumpPath $finalBackupPath -DumpSha256 $finalBackupSha256
```

This command restores the final SQL locally and runs the published `release/migration/dist/import.mjs cutover`. It writes fixed snapshot and feed keys directly to the verified production bucket before public routing, verifies each S3 GET and enumerates all keys. Use the resulting receipt for the final counts and actual production duration. Then run the agreed pre-DNS checks for both legacy hosts, public and unlisted reads, OAuth and disposable account save/fork/upload/delete. The owner switches DNS only after these pass and the backup is recoverable.

If a check fails before the first real v2 write, keep DNS on v1 and preserve the failed target and its receipt for diagnosis. The owner can reopen v1 writes and reschedule. Rebuild an empty target and empty private object prefixes for the next attempt using a fresh frozen dump. Once v2 accepts user writes, keep PostgreSQL authoritative. Roll the shell, Worker and Function back to the previous compatible manifest while preserving rows and objects, and repair data forward. The owner coordinates retirement of the old droplets after verifying normal public routing and the independent backup.
