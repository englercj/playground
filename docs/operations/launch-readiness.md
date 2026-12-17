# Pixi Playground v2 launch checklist

**December 17, 2026 · [Pixi Playground v2 is live](https://www.pixiplayground.com).** Signed [v2.0.0](https://github.com/englercj/playground/tree/v2.0.0) points to `8d20897f8cb689a8e81a230df41aed90357bfa85`. Public routing and signed-in writes are enabled. The owner exception is absent. PostgreSQL is authoritative. Keep the frozen v1 export and use [forward-only recovery](#forward-only-recovery).

The tag added the acceptance checklist to the tested commit. All 58 release files matched the earlier accepted build. The [tagged commit's CI](https://github.com/englercj/playground/actions/runs/50129103159) and [full staging deployment](https://github.com/englercj/playground/actions/runs/50131385448) passed. Release manifest SHA-256 was `a72014c163951c1d86916b181767679a867cec0f64b4083027a31e1f4f67e5a5`. The earlier device measurements and digests below retain their original commit.

| Release decision | Result |
| --- | --- |
| Staging rehearsal | `542a40de7c4ad8317f2483aedbaeeaaec4a8426d` · [49062136455](https://github.com/englercj/playground/actions/runs/49062136455) |
| Accepted staging candidate | `3aa7c89cb6c8c2fef61e619380cac3278613080f` · [49222551204](https://github.com/englercj/playground/actions/runs/49222551204) |
| Production approval | englercj reviewed the protected tag deployments. See [cutover results](#3-coordinate-cutover). |
| Read-only window | V1 freeze at 19:22:25 UTC, December 17. Verified a normal signed-in save at 20:11:10 UTC, within the agreed 90 minutes. |
| Final migration | 17,680 source playgrounds, 14,606 verified imports, 3,074 approved exclusions. |
| Retirement | The owner switched off the DigitalOcean droplets. Legacy routing and CI cleanup completed. Thumbnail backfill remains separate. |

## Hosted staging rehearsal

The owner approved serving the December 12 snapshot on public staging. The app preserves the original public and unlisted visibility of retained playgrounds. Anyone with an unlisted URL can open it. The December 13 check confirmed `X-Robots-Tag: noindex, nofollow, noarchive` on the gallery response. Staging edits, claims and generated thumbnails do not transfer to production.

### Latest import and verification

| Check | December 12 result |
| --- | --- |
| Package | [CI 49060950708](https://github.com/englercj/playground/actions/runs/49060950708) and [full staging 49062136455](https://github.com/englercj/playground/actions/runs/49062136455) passed. All 56 files matched the clean Windows build. Manifest SHA-256 `cee366f75ac3a042f0895438b981187a78e2db9f8d0473189aa6c86aa77a1a38`. |
| Source | Consistent binary MySQL export at 18:40 UTC with v1 writes open. SHA-256 `6dfd20c47428ab2db14f887fee7cef16cf28c99859efd242790b7f3a29197e87`. A new export is required at freeze. |
| Reconciliation | **17,678 source records = 14,604 imported + 3,074 skipped**. All IDs accounted for. Every retained source hash matched. Source and target aggregate SHA-256 `2fbe0d650ac83d70fb197082ca566291374edae1201135ff7b8028977649ccc2`. |
| [Exclusions](../../migration/README.md#reusable-migration-decisions) | 1,590 exact `e` selectors, 1,400 untouched starters and 84 individually reviewed starter copies. All 84 reviewed links and three sampled `e` links returned 404. Excluded links will also be unavailable on v2 production. |
| Retained data | 14,280 public, 324 unlisted, zero owners at import, 1,983 external scripts, 595 gallery pages. Verified all 14,604 hosted snapshots and the default feed. |
| Decision reuse | Staging reused **17,678 of 17,678** local decisions. Keep `pixi-v1-decisions.json` beside the next private export. Re-evaluate new or changed rows and review the final differences. Lookup SHA-256 `3863e1a0e39f6f62f583024e483e3030a34c3a1adbd49aaf25d2e5aa893b1728`. |
| Runtime mapping | Inferred 6,783 `master` aliases including one `Master` mapped to 5.1.1, plus 2,988 `release` aliases. Verified hashes for all 151 selected jsDelivr builds and six version picker samples. The source APIs and edit date estimate the version originally used. |
| [Playback audit](../../migration/README.md#legacy-playback) | 8,220 exact CDN matches, 5,668 changed builds, 50 unavailable builds, three unresolved selectors, 656 external HTTPS runtimes and seven mixed-content URLs. All 12 local comparisons with v1 passed. Playback across the full library remains best effort. |
| Restore through verification | 47.858 s locally on Windows with Docker. 533.398 s (8 min 53 s) from the workstation to hosted staging. Excludes deployment, thumbnail generation and the v1 export. |
| Hosted Chrome | Signed-out desktop and phone viewport passed pagination, search, missing pages, legacy redirects, and public and unlisted rendering. Three document hashes matched, including the 1,020,449-byte source. Each read went from MISS to HIT. |
| Reset and Auth | [Reset from the empty parent](../../migration/README.md#hosted-staging-rehearsal) passed the parent check. Separate signing keys and database passwords, shared GitHub App. The anonymous request reached GitHub with the staging callback. An earlier attended save, signed-out read and delete on this shared app passed on [`d8758cc`](https://github.com/englercj/playground/commit/d8758cc86a0b848b83ccf6a29056d05901c76a52). |

The staging workflow deployed **after** reconciliation. Production deploys to gated candidate hosts **before** import. Keep the private commands, archive digests, deployment receipt, browser output and aggregate checks in `.local/evidence/staging-reviewed-20261212/`. The restricted local and staging import receipts are `v2-332fd757ade644e894b6c242588312aa` and `v2-6d760a6519f641a481ad27348f700536`. Keep the dump, decision table and per-record ledgers off GitHub.

### Reset automation and thumbnail trial

Three sandboxed Chrome contexts on Windows sampled the 100 most recently updated public imports in each run. They allowed the app, jsDelivr Pixi builds and three reviewed sample texture URLs. The capture excluded blank canvases.

| Trial | Published | First page | Unresolved | No visible canvas | Blank | PNG bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | 28/100 | 20/24 | 67 | 4 | 1 | 145,534 |
| After mapping aliases and excluding `e` and untouched starters | 36/100 | 19/24 | 56 | 5 | 3 | 164,291 |
| After the 84 reviewed exclusions and `Master` mapping | 76/100 | 19/24 | 0 | 10 | 14 | 364,394 |
| **1280 × 720 refresh of the same 100** | **74/100** | **19/24** | **0** | **10** | **16** | **357,634** |

The second and third trials shared 44 playgrounds with identical capture outcomes. The 56 replacements produced 40 previews. The first 24 entries stayed the same. This change reflects which playgrounds were sampled. Network restrictions and timeouts can also affect results.

- [x] In the third trial, capture took 165.418 s, publication and storage readback 47.912 s, and public verification 26.299 s. The 640 × 360 PNGs added 364,394 bytes, snapshot references added 6,232 bytes and the first feed added 1,558 bytes before database and provider overhead.
- [x] Signed-out Chrome loaded all 19 available first-page images at 1,440 and 412 CSS pixels. Before the refresh, all 100 live document hashes and all 76 published image hashes matched. Earlier trial receipts are in `.local/evidence/staging-thumbnails-20261212/` and `.local/evidence/staging-mapping-20261212/`.
- [x] On December 13 the local wide capture took 130.298 s. Staging publication and readback of 74 replacements took 81.619 s. Two previous captures showed only a blank canvas beside a strip of the page. They now use placeholders. Of the new images, 60 fill the tile and 14 retain a different canvas ratio. The previous immutable media remain in staging storage.
- [x] With staging serving `cecc1dd`, verified all 100 document hashes, all 74 public PNG hashes and 19 first-page images in signed-out desktop and phone-viewport Chrome. Repeating the publication check found all 74 unchanged. The local capture patch and receipts are in `.local/evidence/wide-thumbnails-20261213/`. This measures a data refresh, separate from deploying hover and editor changes.
- [x] The owner approved a separate thumbnail backfill after cutover. Run it on the owner's workstation in batches, starting with recent public imports. No thumbnail work is needed during the freeze.
- [ ] After launch, run the [shared thumbnail backfill](thumbnails.md) and record progress across batches. Skip existing previews, recheck visibility and document hashes before publishing and verify the resulting snapshots and gallery. Use the live preview policy with the capture tool's public HTTPS safeguards.

## 1. Accept the final candidate

- [x] Selected the signed main commit `3aa7c89cb6c8c2fef61e619380cac3278613080f` for the GitHub-only launch. Google and email/password remain deferred. Verified [CI 49221786451](https://github.com/englercj/playground/actions/runs/49221786451), [full staging 49222551204](https://github.com/englercj/playground/actions/runs/49222551204), the deployment receipt and the live release ID.
- [x] Matched all 58 files across a clean Windows clone, CI and staging. Recheck artifact availability at promotion. All digests below are SHA-256.

| Artifact | Digest | Expires in UTC |
| --- | --- | --- |
| Release manifest | `53e4820b4666c2e76f17d5c3f73d0ccf7b54a7c3b946a164a6207f647c645c7d` | Retained locally |
| CI release | `3563f5b54b05ea7da09c820e3f740010f2a8fad9cf1e5a6def0bd4b2a205fab6` | February 12, 2027 05:50:59 |
| Staging release | `c8cee7b74348c2cd28df9b2228a4d717641778ee60ac9cf29e4ecdb8854028fc` | February 12, 2027 05:52:08 |
| Deployment receipt | `7ca7b1da2cd195c6af9463b7712b340d6caca40ef238fed61d622817357867fc` | March 14, 2027 05:51:23 |

### December 17 acceptance

The [candidate evidence](release-evidence.md) covers five environments. Keep `report/evidence.json`, `report/handoff.md`, `commands.md` and the supporting receipts in the operator’s private `.local/evidence/3aa7c89-acceptance-20261217/` directory. All five checks ran on the accepted SHA. `final.json` records the cleanup and supplemental checks. The SHA-256 of `report/evidence.json` is `30e61a4dd6d570e4aa69647c302652b7e3e1a8184fc3482a189d92a609369b98`.

- [x] **Clean Windows build** passed lint, type checks, 41 unit tests, 11 PostgreSQL 18 integration tests, packaging and release verification. Removed the temporary clone and stopped the test database.
- [x] **Chrome** passed 50 desktop and 42 phone-viewport cases per run on local Windows, hosted Linux CI and Windows against staging. Eight desktop-only tests skipped at phone width. The first staging suite missed the expected Discover link with both fixtures unlisted. Repeated the full suite with the synthetic owner fixture public.
- [x] **Staging** rendered guest edits in both files through reload without API writes. GitHub sign-in preserved the draft, Save returned 201 and a fresh signed-out browser rendered it. Saving again replaced the cached bytes and ETag. Visibility, fork, three foreign-owner denials, upload, texture rendering, deletion, 200 playgrounds, 50 MiB and HTTP 429 on save 61 passed.
- [x] **Provider measurements** showed one storage GET each for the snapshot and texture, a cold MISS and repeat HIT, and zero Function calls and zero runtime SQL statements between positive controls. The first two receipts missed late Function log boundaries for the texture. Both original windows passed on re-read. A private copy of the [attended harness](../../api/acceptance/README.md) waited 40 seconds for log ingestion before each full Function query, preserving all assertions and the original receipts.
- [x] **USB Pixel 10 Pro XL** on staging over Wi-Fi, Android 17, Chrome 159.0.8154.81. Isolated existing Chrome tabs and brought each test tab to the foreground after connection and navigation timeouts. Three samples per case gave medians of 1,697.4 ms cold, 1,485.4 ms warm and 651 ms after editing. All three edits changed the rendered pixels. The first cold load took 23,940.7 ms. Five additional cache-disabled loads took 1,615.5–2,694.8 ms. The cause of the outlier remains unknown. See `phone.json` and `cold.json`.
- [x] **Local migration** used the packaged importer on the [December 12 export](#latest-import-and-verification). All 17,678 decisions were reused. The 14,604 retained records matched, 3,074 were excluded and all 12 comparisons with the v1 worktree passed. Restore through verification took 49.215 seconds. Playback across the full library remains best effort, including [50 unavailable builds and three unresolved selectors](#latest-import-and-verification). See the [final frozen run](#3-coordinate-cutover).
- [x] **Cleanup** removed the synthetic fixtures and confirmed 404s. All 14,604 active staging rows matched their pre-test fingerprint. The default gallery matched its original digest. Deleted test projects leave normal tombstones and accepted test saves count toward the staging account’s rolling hourly allowance.
- [x] **Isolation checks** found distinct hosted signing keys and rejected cross-issuer tokens locally in both directions. The packaged Worker passed the simulated pre-DNS media check in Chrome. See the [production results](#3-coordinate-cutover).

### Acceptance baseline

The December 12 acceptance run on [`dc2e94b`](https://github.com/englercj/playground/commit/dc2e94bc234ab724cbfc72628b61812faff296a4) passed [CI 49001815701](https://github.com/englercj/playground/actions/runs/49001815701) and [full staging 49003729304](https://github.com/englercj/playground/actions/runs/49003729304). The results below belong to that earlier build. Its manifest SHA-256 is `faa0c7adf0332301b4353d89894702771a3aa9f974c085763803ddb36aa546c6`. Private evidence is in `.local/evidence/dc2e94b-acceptance/`.

- [x] Local build, lint, type checking, 27 unit tests and 11 PostgreSQL 18 integration tests passed. Chrome locally and against staging each passed 29 desktop and 24 phone-viewport cases. Five desktop editor cases skipped at phone width in each run.
- [x] Staging guest edits to both files survived reload and rendered without API writes. In the [attended session](../../api/acceptance/README.md) the guest edited the imported helper, signed in with GitHub and saved. A fresh signed-out browser rendered it. Saving again changed the ETag and returned the new bytes. Visibility, fork lineage, three foreign-owner denials (403), deletion and cleanup passed. Capacity reached 200 playgrounds and 50 MiB. Save 61 returned 429.
- [x] Cold snapshot and texture reads each reached object storage once, followed by a CDN hit. Both had zero Function and runtime SQL activity between positive controls. The first run had delayed texture logs. A second attended run passed without amending the receipt.
- [x] Local integration covered competing claims, failed publication, the 5 MiB upload boundary and oversized legacy forks. Both hosted issuers exposed distinct Ed25519 keys. The packaged verifier accepted its own issuer and rejected the other in both directions using one local test key. Live production sessions remain untested.
- [x] USB Pixel 10 Pro XL, Android 17, Chrome 158.0.8127.107, Wi-Fi on staging. Three runs per case gave median times to frame of 1,578.5 ms cold, 1,339 ms warm and 655.2 ms after editing. Individual samples are in `phone.json`.
- [x] On December 12 the owner confirmed only the hosted v1 page was a supported API consumer. No external client compatibility work is required. Keep v1 writes running during rehearsal and drain them at the separately approved freeze. The rehearsal snapshot cannot replace the final export.

## 2. Prepare production

**December 13 preflight.** The checks below describe the state before promotion. The staged app and production use distinct credentials.

- [x] Refreshed and verified the [1Password items and encrypted profiles](operator-secrets.md#refresh-branch-credentials) for both environments. Read-only checks connected as both scoped roles on both branches. Production Auth and storage matched Neon, and both production buckets listed empty. The production Function URL and `endpoints-production` sync followed deployment.
- [x] Confirmed required GitHub reviewers, the `v2.*` tag restriction, both public gates set to false and no smoke exception. No production workflow runs were present.
- [x] On December 12, verified separate production runtime and migration grants with a rolled-back table test. The public schema and both buckets were empty. Snapshots are private and media allows public reads. Verified scoped reader and publisher access.
- [x] Enabled production Auth and verified the GitHub provider registration and trusted candidate and www origins. The live OAuth round trip awaits the candidate deployment and import.
- [x] The December 12 environment check recorded 17 variables, owner review, ruleset `29372250` and owner bypass capability. Confirmed the three [deployment secrets](operator-secrets.md) by name on December 13. The production deployment token expires January 11, 2027 at 17:40:55 UTC. The zone-only purge token has no expiry and the owner will rotate it manually. The staging deployment and purge tokens expire January 9, 2027 at 23:59:59 UTC.
- **Owner exception** — Neon branch protection is unavailable on Free. GitHub approvals cannot prevent direct branch deletion or reset. The project key in both environments can reach both branches. The owner also deferred independent backup copies. A fresh consistent export, checksum, tested restore and retention of v1 through verification remain necessary.
- [x] Exercised [pre-DNS media testing](release.md#pre-dns-media-check) in Chrome with the packaged Worker, simulated storage and a loopback transport. An opaque frame decoded and read the expected pixel from the canonical URL. The [live checks](#3-coordinate-cutover) followed deployment.
- [x] The owner will use their own GitHub account for production smoke testing. After import and the owner's attended login, automated checks may use that session for disposable test playgrounds and uploads. Keep the account, existing projects and real edits intact. Leave `APPROVED_SMOKE_SUBJECT` unset until the production subject is verified.
- [x] The owner started the window on December 17 after the production preflight and credential checks.

### Capacity and launch window

The earlier capacity measurements predate the latest full staging import. Recheck database and object storage, compute, egress and Worker requests before scheduling. Include both branches, migration traffic and any planned thumbnail generation.

Staging and production share the [Neon Free](https://neon.com/pricing) project. Check the [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) against expected public traffic. Synthetic staging usage alone cannot predict launch traffic.

The latest hosted rehearsal took **8 minutes 53 seconds** from starting the local restore through verification. The original live export took another 5.7 seconds. Allow additional time for the write drain, final export validation, smoke tests and DNS. Keep the rehearsal snapshot separate from the final frozen export.

Plan for **90 minutes read-only**. Prepare the candidate before the freeze. Allow 15 minutes to drain, export, checksum and restore, 30 for import and verification, 20 for smoke checks and review, and 25 for routing checks. At minute 65, report any blockers to the owner and revise the estimate if needed. Extend the read-only period for repairs. Keep the write gates closed until checks pass and the owner approves.

## 3. Coordinate cutover

The owner separately approved deployment, the freeze and import, DNS, public writes and retirement. All times below are UTC on December 17, 2026. Keep the restricted dump and individual reconciliation records outside the repository. Local release evidence is under `.local/evidence/8d20897-*` on the operator workstation.

- [x] [Gated production](https://github.com/englercj/playground/actions/runs/50134233254) promoted the matching staging package. Verified candidate TLS and both closed gates, refreshed the production Function URL and synchronized the endpoint profile. All nine application tables and both buckets were empty before import.
- [x] The database-level freeze drained v1 writes. A fresh connection received MySQL error 3989 and reads remained healthy. The 161,140,542-byte export had SHA-256 `3a9e038216f7b419cc5d8b15430018950635893702c26c3b1be4fcc0d9df8d42`. An isolated restore matched all five source table counts and checksums.
- [x] Local rehearsal reused 17,678 decisions and retained both new public playgrounds. All 12 playback comparisons passed. The production import reused all 17,680 decisions and took 557.528 seconds including restore. Verified 14,282 public and 324 unlisted records, 1,983 scripts, all snapshots and 596 gallery pages. The feed and snapshots totaled 87,914,693 bytes. Source and target UTF-8 aggregates matched. The skips were 1,590 invalid `e` selectors, 1,400 unchanged starters and 84 reviewed starters.
- [x] [Owner smoke](https://github.com/englercj/playground/actions/runs/50140319233) followed verification of the production GitHub link. Candidate save, replacement, fork, visibility, upload, preview and deletion passed. Only disposable content was modified.
- [x] [Public cutover](https://github.com/englercj/playground/actions/runs/50142680729/attempts/2) passed after Cloudflare rejected automatic replacement of the old A records. Preserved previous settings, bound media, www and apex individually, and verified DNS, TLS, 308 redirects, legacy links, signed-out reads and owner smoke with public media. Mail records were unchanged.
- [x] [Removed the exception](https://github.com/englercj/playground/actions/runs/50145199253) and verified the active binding was absent. The owner received the expected read-only response while writes were still closed.
- [x] [Opened signed-in writes](https://github.com/englercj/playground/actions/runs/50146281600) on Function deployment 6. During the first minute after deployment, five library requests and one create returned 503. The last observed 503 was at 20:10:09. The same account then passed 16 consecutive library probes, created and updated an unlisted playground, verified cache replacement, rendered it signed out and deleted it. Anonymous cloud access returned 401. On future gate changes, check repeated authenticated requests before declaring success.
- [x] Confirmed public traffic reached v2 and rehashed the verified final export. The owner deferred independent database backup copies and reported powering off both droplets. Removed the old Travis CI webhook, two v1 cache rules and the unused S3 alias. Retained mail, staging, candidate and shared rate-limit configuration.

## Forward-only recovery

Preserve the export, import receipts and all acknowledged v2 writes. Keep routing on v2. Follow the [recovery runbook](release.md#forward-only-recovery) to coordinate any write pause and repair forward.
