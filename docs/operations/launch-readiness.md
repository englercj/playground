# Pixi Playground v2 launch checklist

**Status** — The [hosted staging rehearsal](#hosted-staging-rehearsal) replaced the previous synthetic site. The owner has not scheduled or approved a cutover. Production deployment, the write freeze, DNS switch, opening writes and v1 retirement each need separate approval.

## Hosted staging rehearsal

On December 12 the owner approved serving the real v1 snapshot on [staging](https://staging.pixiplayground.com/) with the original public and unlisted visibility. Staging responses carry `X-Robots-Tag: noindex, nofollow, noarchive`. Anyone who knows an unlisted URL can open it. Staging edits and claims do not carry into production.

| Check | Observed result |
| --- | --- |
| First hosted rehearsal | [`a248e94c597a4d8a9725213bd95a16603d9a8e29`](https://github.com/englercj/playground/commit/a248e94c597a4d8a9725213bd95a16603d9a8e29), [CI 49011128814](https://github.com/englercj/playground/actions/runs/49011128814), [full staging 49012944007](https://github.com/englercj/playground/actions/runs/49012944007) |
| Package | All 56 files matched the clean local build and both hosted releases. Manifest SHA-256 `819e4ea63cd39b99a42fd0279d37a6f7d21c8c657bb488348b247b4480212d0b`. Only the edge Worker and importer changed from the acceptance baseline. |
| Source | December 12 at 18:40 UTC, consistent binary MySQL export while v1 writes stayed open. Two records added since the previous rehearsal. |
| Local and hosted verification | 17,678 playgrounds, 17,354 public, 324 unlisted, 1,983 external scripts, 724 pages, zero unmatched IDs and zero owners at import. Compared raw hashes, converted text, metadata and playback classifications for every row. |
| Hosted storage | Verified 17,678 snapshots and one feed. Anonymous storage GET returned 403. Three edge samples matched the publication hashes, including the 1,020,449-byte source. All three returned MISS then HIT. |
| Browser | Signed-out Chrome on desktop and phone viewport passed pagination, search, missing items, legacy links on both staging hosts and pixel checks for public and unlisted v5 examples. The physical phone and attended tests below belong to the earlier build. |
| Operator evidence | `.local/evidence/staging-rehearsal-20261212/report/` and the private [import receipts](../../migration/README.md#hosted-staging-rehearsal) |

The child reset copied parent roles, credentials and the Auth signing key. Staging now uses dedicated database and storage bindings and a separate signing key. The production database still had zero public tables and zero Auth users after rehearsal. The new staging release was deployed **after** reconciliation to keep application traffic away during import. Production promotion instead deploys the candidate with writes gated before the final import.

### Reset automation and thumbnail trial

The second rehearsal used [`6f4195a`](https://github.com/englercj/playground/commit/6f4195ad8a0ffe08930c44ac7f067c9fe987132b), [checks 49035847201](https://github.com/englercj/playground/actions/runs/49035847201) and [full staging 49037363974](https://github.com/englercj/playground/actions/runs/49037363974). All 56 files matched on Windows, GitHub CI and staging. Manifest SHA-256 `286d89af860dee83ea1d8c78d76de4e1827b38dbcb4f165338a16a25b1099993`. The same export reconciled against both earlier ledgers with 17,678 matches and zero differences in 644.311 seconds. The final parent metadata check failed after reconciliation. It passed in a fresh process before the operator dispatched the full deployment. The later retry fix was tested with a simulated dropped connection. The full reset was not repeated for that fix.

Signed-out Chrome on desktop and a phone viewport passed pagination, search, missing pages, public and unlisted playback, legacy redirects and the three snapshot hash and CDN checks. The trial images were reattached after the reset. All source and image hashes passed again. See `.local/evidence/staging-thumbnails-20261212/` for receipts.

The [staging reset procedure](../../migration/README.md#hosted-staging-rehearsal) uses the shared GitHub App with both callback URLs. The December 12 reset preserved the GitHub provider. The staging authorization request reached GitHub with the staging callback. The two Auth issuers exposed distinct Ed25519 keys. Staging trusts only its own app origin. The two branches use the same scoped role names and different passwords. The rehearsal also found inherited copies of the owner and previous production roles. Rotating those copies on staging left the production logins unchanged.

| December 12 trial on migrated staging | Result |
| --- | --- |
| Most recently updated public playgrounds | 28 of 100 had nonblank stills, including 20 of the first 24 |
| Failures | 67 unresolved runtimes, four without a visible canvas in the capture window and one blank canvas |
| Timing on Windows, three isolated Chrome contexts at a time | 51.273 s for the measured capture pass, 19.652 s for publication and storage readback, 19.773 s for public verification. Excludes setup, the diagnostic pass, CDN purge and database restore. |
| Storage | 145,534 bytes of 640 × 360 PNGs, 2,296 additional snapshot bytes and 1,640 additional feed bytes, excluding database and provider overhead |
| Verification | All 100 document hashes and 28 media hashes matched. Signed-out Chrome loaded every available first-page image at 1,440 and 412 CSS pixels. |

The capture only allowed the app, Pixi builds from jsDelivr and three reviewed Pixi sample image URLs. The pass skipped unresolved versions and excluded single-color canvases. No runtime substitutions or user edits were made. The 65 entries with selector `e` in this sample all had the same document. The staging database contained 1,506 public copies of that document. The overall success rate is a poor estimate for the rest of the library. The trial is separate from the importer. Decide whether to generate more images and how to handle repeated entries before a wider rollout.

- [x] On December 12, [`d8758cc`](https://github.com/englercj/playground/commit/d8758cc86a0b848b83ccf6a29056d05901c76a52) passed [CI 49038616214](https://github.com/englercj/playground/actions/runs/49038616214) and [full staging 49039137227](https://github.com/englercj/playground/actions/runs/49039137227). All 56 release files matched the clean Windows build and the previous staging build. Manifest SHA-256 `1544896dc1fffcff6b68b7597ee91587558caf73f625ef438a170ecbc239f922`.
- [x] Attended GitHub sign-in through the shared app returned to the two-file starter on staging. Save returned 201, a signed-out GET returned 200 for the same playground, and the link returned 404 after deletion. See `signin.json` in the trial evidence directory.
- [x] Refreshed the Neon Staging vault item and synced four encrypted profiles. Both database roles connected, the runtime lacked schema creation and Auth schema access, both buckets allowed reads, and the Auth and Function URLs matched the provider. After cleanup there were 17,678 active playgrounds, none claimed, with 28 previews.
- [ ] Decide on a release tag only after reviewing the staging rehearsal. For production, take a new export under the approved write freeze.

## Acceptance baseline

| Decision | Record |
| --- | --- |
| Tested commit on main | [`dc2e94bc234ab724cbfc72628b61812faff296a4`](https://github.com/englercj/playground/commit/dc2e94bc234ab724cbfc72628b61812faff296a4) |
| Hosted runs | [CI 49001815701](https://github.com/englercj/playground/actions/runs/49001815701) and [full staging 49003729304](https://github.com/englercj/playground/actions/runs/49003729304), attempt 1 |
| Manifest SHA-256 | `faa0c7adf0332301b4353d89894702771a3aa9f974c085763803ddb36aa546c6` |
| Private operator evidence | `.local/evidence/dc2e94b-acceptance/` contains `report/handoff.md`, `report/evidence.json`, `supplement.json`, `benchmark.json` and the logs. Keep dumps, secrets and per-record evidence off GitHub. |
| Owner decisions, December 12 | Stay on Free. Defer paid Neon branch protection and independent backup copies. Rotate the production purge token manually. |
| Production tag, job and approver | Pending |
| Window, time zone, rollback deadline and decision owner | Proposal below, pending owner agreement |
| Frozen export, reconciliation and production smoke receipts | Pending |
| DNS switch, first real v2 write and retirement | Pending |

Use this baseline to identify prior measurements. Recheck affected behavior when the build or environment changes. Never tag a newer commit solely because it is at the tip of main.

## 1. Accept the final candidate

All measurements below are from December 12 on the selected commit. No test results were carried forward.

- [x] Verified that the staging deploy and purge credentials expire on January 9, 2027 at 23:59:59 UTC. The CI and staging packages expire February 10, 2027 at 17:11 and 17:27 UTC respectively. Recheck availability before promotion.
- [x] A clean Windows clone, CI and the full staging deployment matched across all 56 files. The [release evidence process](release-evidence.md) captured archive digests, commands, receipt hashes and manifest. Removed the temporary clone and disposable database. Only main and the existing `release/v1.x` worktree remain.
- [x] Local build, lint, type checking, 27 unit tests and 11 PostgreSQL 18 integration tests passed. Chrome locally and against staging each passed 29 desktop and 24 phone-viewport cases. Five desktop editor cases skipped at phone width in each run.
- [x] Staging guest edits to both files survived reload and rendered without API writes. In the [attended session](../../api/acceptance/README.md) the guest edited the imported helper, signed in with GitHub and saved. A fresh signed-out browser rendered it. Saving again changed the ETag and returned the new bytes. Visibility, fork lineage, three foreign-owner denials (403), deletion and cleanup passed. Capacity reached 200 playgrounds and 50 MiB. Save 61 returned 429.
- [x] Cold snapshot and texture reads each reached object storage once, followed by a CDN hit. Both had zero Function and runtime SQL activity between positive controls. The first run had delayed texture logs. A second attended run passed without amending the receipt.
- [x] Local integration covered competing claims, failed publication, the 5 MiB upload boundary and oversized legacy forks. Both hosted issuers exposed distinct Ed25519 keys. The packaged verifier accepted its own issuer and rejected the other in both directions using one local test key. Live production sessions remain untested.
- [x] USB Pixel 10 Pro XL, Android 17, Chrome 158.0.8127.107, Wi-Fi on staging. Three runs per case gave median times to frame of 1,578.5 ms cold, 1,339 ms warm and 655.2 ms after editing. Individual samples are in `phone.json`.
- [x] The [local rehearsal](../../migration/README.md) of the December 10 dump verified 17,676 snapshots including the 1,020,449-byte source, 17,352 public, 324 unlisted, zero assigned owners, zero unmatched records and 723 gallery pages. Source and target aggregate SHA-256 matched at `4e7181bcc86922ed90ab924713c35dd7fe789bbdfcc7e53820cb479c0d560dcb`. Ten synthetic and two archived v4/v5 playback samples matched v1.
- [x] The [runtime audit](../../migration/README.md#legacy-playback) counted 5,848 matching builds, 1,976 changed files, 59 unavailable builds, 9,103 unresolved relative selectors, 683 external HTTPS runtimes and seven mixed-content URLs. Playback outside the sample remains best effort.
- [x] On December 12 the owner confirmed only the hosted v1 page was a supported API consumer. No external client compatibility work is required. Keep v1 writes running during rehearsal and drain them at the separately approved freeze. The rehearsal snapshot cannot replace the final export.

## 2. Prepare production

Verified December 12. No production app deployment, migration or DNS change has run.

- [x] Verified separate production runtime and migration grants with a rolled-back table test. The public schema and both buckets were empty. Snapshots are private and media allows public reads. Verified scoped reader and publisher access.
- [x] Enabled production Auth and verified the GitHub provider registration and trusted candidate and www origins. The live OAuth round trip awaits the candidate deployment and import.
- [x] Verified the GitHub production environment with 17 variables, owner review and only protected `v2.*` tags. The sole owner can approve their own job and bypass tag ruleset `29372250`. Both public gates are false. Confirmed the three [deployment secrets](operator-secrets.md) by name. The production deployment token expires January 11, 2027 at 17:40:55 UTC. The zone-only purge token has no expiry.
- **Owner exception** — Neon branch protection is unavailable on Free. GitHub approvals cannot prevent direct branch deletion or reset. The project key in both environments can reach both branches. The owner also deferred independent backup copies. A fresh consistent export, checksum, tested restore and retention of v1 through verification remain necessary.
- [x] Exercised [pre-DNS media testing](release.md#pre-dns-media-check) in Chrome with the packaged Worker, simulated storage and a loopback transport. An opaque frame decoded and read the expected pixel from the canonical URL. Actual candidate TLS, media and public routing checks await their respective deployments.
- [ ] Arrange an owner-approved disposable smoke identity. Leave `APPROVED_SMOKE_SUBJECT` unset until its production subject is verified. Remove the exception after testing.
- [ ] Agree on the window and abort criteria below. Recheck capacity and expiry before scheduling.

### Capacity and proposed window

The provider check recorded 9,986,048 bytes in staging Postgres and 8,331,264 in production. Staging buckets held 1,969,096 bytes. The project API reported 5,401 compute seconds and 14,167,065 transfer bytes. Local rehearsal used 88,282,815 database bytes and 91,190,913 snapshot bytes. [Neon Free](https://neon.com/pricing) includes 1 GB database storage, 5 GB object storage, 100 CU-hours and 5 GB monthly egress per project. Staging and production share those allowances. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 requests per UTC day. From midnight to 17:47 UTC on December 12, account analytics showed 5,768 staging requests and zero errors. These observations do not predict public traffic.

The full hosted rehearsal took **10 minutes 53 seconds** from starting the local MySQL restore through verification. The source export took another 5.7 seconds. Database import took 17 seconds, snapshot publication and reconciliation took 9 minutes 26 seconds and the remaining time covered restore, discovery verification and setup. Allow additional time for the write drain, deployment, smoke tests and DNS.

Propose **90 minutes read-only**. Allow 15 minutes to drain, export, checksum and restore, 30 for import and verification, 20 for smoke checks and review, and 25 for routing checks or rollback. Prepare the candidate before the freeze. If reconciliation or smoke fails, or there is no go decision by minute 65, keep writes closed and follow rollback with the owner. Never use the estimate as evidence of a production pass.

## 3. Coordinate cutover

Follow the [promotion commands](release.md#production-promotion) and [frozen import procedure](../../migration/README.md#production-freeze-and-rollback). Record each approval and result above.

- [ ] With approval, sign the release tag at the accepted SHA and promote the matching staging artifacts to the candidate hosts. Save the existing web DNS records, proxy flags and TTLs.
- [ ] Confirm empty target tables and snapshot/feed prefixes. **Defer signed-in app tests until after import.** Even opening My Playgrounds can create an account and block the importer.
- [ ] With freeze approval, drain v1 POST and PUT requests including direct origin access. Keep reads available. Take a fresh consistent export, checksum it and verify restoration. Record the decision on independent copies.
- [ ] Verify the extracted release against the accepted commit. Import the final dump, reconcile every record and visibility count, verify all snapshots and the default feed, and record exceptions, storage usage and elapsed time.
- [ ] Test both legacy hosts, public and unlisted links, GitHub sign-in, disposable save, fork, upload, rendering and deletion on production. Confirm persisted results and review errors.
- [ ] With DNS approval, switch the apex, www and media hosts. Preserve mail records. Verify TLS, redirects, legacy links and a disposable authenticated save over public DNS.
- [ ] Obtain separate approval to enable public writes. Record the first real write and monitor errors. Before retiring v1, verify that traffic has moved and the final export is recoverable. Review the backup decision and obtain separate retirement approval.

## Rollback decision

**Before the first real v2 write**, keep writes closed, preserve failure evidence, restore the recorded v1 routing if needed, verify v1 and reopen its writes with the owner. Retry with an empty target and a fresh freeze and backup.

**After the first real v2 write**, close writes while investigating and keep PostgreSQL authoritative. Preserve acknowledged writes and repair forward. The first launch has no previous compatible production v2 release. See the [rollback runbook](release.md#rollback).
