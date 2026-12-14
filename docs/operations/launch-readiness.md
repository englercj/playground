# Pixi Playground v2 launch checklist

**December 13, 2026 · Feedback review in progress.** The [migration rehearsal](#hosted-staging-rehearsal) used `542a40d`. Wait for the owner to finish reviewing changes before [final acceptance](#1-accept-the-final-candidate). The owner agreed to a [90-minute read-only window](#capacity-and-launch-window) with forward-only recovery. The date and time are open. Production deployment, the v1 write freeze, DNS cutover, opening writes and v1 retirement each need separate owner approval.

| Release decision | Status |
| --- | --- |
| Rehearsal commit and full staging run | `542a40de7c4ad8317f2483aedbaeeaaec4a8426d` · [49062136455](https://github.com/englercj/playground/actions/runs/49062136455) |
| Accepted commit, signed tag, production job and approver | Pending. No `v2.*` tag or production workflow run as of December 13. |
| Read-only window | 90 minutes agreed. Confirm start date, time and time zone with the owner. |
| Frozen export, reconciliation and production smoke receipts | Pending |
| DNS switch, first real v2 write and retirement | Pending |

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
| Reset and Auth | [Reset from the empty parent](../../migration/README.md#hosted-staging-rehearsal) passed the parent check. Separate signing keys and database passwords, shared GitHub App. The anonymous request reached GitHub with the staging callback. The last attended save, signed-out read and delete on this shared app passed on [`d8758cc`](https://github.com/englercj/playground/commit/d8758cc86a0b848b83ccf6a29056d05901c76a52). |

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
- [ ] After launch, run the [shared thumbnail backfill](thumbnails.md) and record progress across batches. Skip existing previews, recheck visibility and document hashes before publishing and verify the resulting snapshots and gallery. Retain the restricted browser network policy.

## 1. Accept the final candidate

- [x] On December 13, verified the live SHA, gallery total, release archives and full deployment receipt. The CI and staging packages expire February 11, 2027 at 03:23 and 03:34 UTC respectively. The staging receipt expires March 13 at 03:33 UTC. Recheck availability before promotion.
- [x] Compared the staged package to the [acceptance baseline](#acceptance-baseline). The importer, edge Worker and two fixture files differ. The Worker adds the staging indexing header. The web, runner and deployed API Function bytes match. The release evidence tool requires an identical payload to reuse earlier receipts automatically.
- [x] Use GitHub for launch. Google and email/password are deferred.
- [ ] After the owner finishes feedback, select the integrated build with the sign-in and claim changes. Review the gallery, exclusions and remaining playback exceptions. Record the exact SHA and matching full staging run.
- [ ] Complete the [candidate evidence](release-evidence.md) for the chosen SHA. Collect fresh local and staging browser reports, the [attended GitHub and provider checks](../../api/acceptance/README.md) and USB Pixel measurements, or record any owner-approved exceptions explicitly. Plan synthetic fixtures and cleanup around the migrated staging data. The latest signed-out cache checks alone do not establish zero Function or SQL activity.

### Acceptance baseline

The December 12 acceptance run on [`dc2e94b`](https://github.com/englercj/playground/commit/dc2e94bc234ab724cbfc72628b61812faff296a4) passed [CI 49001815701](https://github.com/englercj/playground/actions/runs/49001815701) and [full staging 49003729304](https://github.com/englercj/playground/actions/runs/49003729304). The results below belong to that earlier build. Its manifest SHA-256 is `faa0c7adf0332301b4353d89894702771a3aa9f974c085763803ddb36aa546c6`. Private evidence is in `.local/evidence/dc2e94b-acceptance/`.

- [x] Local build, lint, type checking, 27 unit tests and 11 PostgreSQL 18 integration tests passed. Chrome locally and against staging each passed 29 desktop and 24 phone-viewport cases. Five desktop editor cases skipped at phone width in each run.
- [x] Staging guest edits to both files survived reload and rendered without API writes. In the [attended session](../../api/acceptance/README.md) the guest edited the imported helper, signed in with GitHub and saved. A fresh signed-out browser rendered it. Saving again changed the ETag and returned the new bytes. Visibility, fork lineage, three foreign-owner denials (403), deletion and cleanup passed. Capacity reached 200 playgrounds and 50 MiB. Save 61 returned 429.
- [x] Cold snapshot and texture reads each reached object storage once, followed by a CDN hit. Both had zero Function and runtime SQL activity between positive controls. The first run had delayed texture logs. A second attended run passed without amending the receipt.
- [x] Local integration covered competing claims, failed publication, the 5 MiB upload boundary and oversized legacy forks. Both hosted issuers exposed distinct Ed25519 keys. The packaged verifier accepted its own issuer and rejected the other in both directions using one local test key. Live production sessions remain untested.
- [x] USB Pixel 10 Pro XL, Android 17, Chrome 158.0.8127.107, Wi-Fi on staging. Three runs per case gave median times to frame of 1,578.5 ms cold, 1,339 ms warm and 655.2 ms after editing. Individual samples are in `phone.json`.
- [x] On December 12 the owner confirmed only the hosted v1 page was a supported API consumer. No external client compatibility work is required. Keep v1 writes running during rehearsal and drain them at the separately approved freeze. The rehearsal snapshot cannot replace the final export.

## 2. Prepare production

**December 13 review.** Production deployment has not started. The staged app and production use distinct credentials.

- [x] Refreshed and verified the [1Password items and encrypted profiles](operator-secrets.md#refresh-branch-credentials) for both environments. Read-only checks connected as both scoped roles on both branches. Production Auth and storage matched Neon, and both production buckets listed empty. Only the production Function URL and `endpoints-production` sync await deployment.
- [x] Confirmed required GitHub reviewers, the `v2.*` tag restriction, both public gates set to false and no smoke exception. No production workflow runs were present.
- [x] On December 12, verified separate production runtime and migration grants with a rolled-back table test. The public schema and both buckets were empty. Snapshots are private and media allows public reads. Verified scoped reader and publisher access.
- [x] Enabled production Auth and verified the GitHub provider registration and trusted candidate and www origins. The live OAuth round trip awaits the candidate deployment and import.
- [x] The December 12 environment check recorded 17 variables, owner review, ruleset `29372250` and owner bypass capability. Confirmed the three [deployment secrets](operator-secrets.md) by name on December 13. The production deployment token expires January 11, 2027 at 17:40:55 UTC. The zone-only purge token has no expiry and the owner will rotate it manually. The staging deployment and purge tokens expire January 9, 2027 at 23:59:59 UTC.
- **Owner exception** — Neon branch protection is unavailable on Free. GitHub approvals cannot prevent direct branch deletion or reset. The project key in both environments can reach both branches. The owner also deferred independent backup copies. A fresh consistent export, checksum, tested restore and retention of v1 through verification remain necessary.
- [x] Exercised [pre-DNS media testing](release.md#pre-dns-media-check) in Chrome with the packaged Worker, simulated storage and a loopback transport. An opaque frame decoded and read the expected pixel from the canonical URL. Actual candidate TLS, media and public routing checks await their respective deployments.
- [x] The owner will use their own GitHub account for production smoke testing. After import and the owner's attended login, automated checks may use that session for disposable test playgrounds and uploads. Keep the account, existing projects and real edits intact. Leave `APPROVED_SMOKE_SUBJECT` unset until the production subject is verified.
- [ ] Confirm the start time with the owner and recheck capacity and credential expiry before scheduling.

### Capacity and launch window

The earlier capacity measurements predate the latest full staging import. Recheck database and object storage, compute, egress and Worker requests before scheduling. Include both branches, migration traffic and any planned thumbnail generation.

Staging and production share the [Neon Free](https://neon.com/pricing) project. Check the [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) against expected public traffic. Synthetic staging usage alone cannot predict launch traffic.

The latest hosted rehearsal took **8 minutes 53 seconds** from starting the local restore through verification. The original live export took another 5.7 seconds. Allow additional time for the write drain, final export validation, smoke tests and DNS. Keep the rehearsal snapshot separate from the final frozen export.

Plan for **90 minutes read-only**. Prepare the candidate before the freeze. Allow 15 minutes to drain, export, checksum and restore, 30 for import and verification, 20 for smoke checks and review, and 25 for routing checks. At minute 65, report any blockers to the owner and revise the estimate if needed. Extend the read-only period for repairs. Keep the write gates closed until checks pass and the owner approves.

## 3. Coordinate cutover

Follow the [promotion commands](release.md#production-promotion) and [frozen import procedure](../../migration/README.md#production-freeze-and-recovery). Record each approval and result above. Use a clean checkout at the accepted SHA for promotion. The [operator guide](operator-secrets.md#refresh-branch-credentials) reflects the updated tooling on main.

- [ ] With approval, sign the release tag at the accepted SHA and promote the matching staging artifacts to the candidate hosts. Save the existing web DNS records, proxy flags and TTLs.
- [ ] After the first deployment, refresh the production item using the current operator tooling and sync `endpoints-production`. Verify the Function URL and candidate TLS with both public gates closed.
- [ ] Confirm empty target tables and snapshot/feed prefixes. **Defer signed-in app tests until after import.** Even opening My Playgrounds can create an account and block the importer.
- [ ] With freeze approval, drain v1 POST and PUT requests including direct origin access. Keep reads available. Take a fresh consistent export, checksum it and verify restoration. Preserve the export and original database.
- [ ] Verify the extracted release against the accepted commit. Import the final dump with the private lookup. Reconcile all imported and skipped IDs, visibility counts, snapshots and the default feed. Review differences from rehearsal, record storage and timing, and investigate unexpected exclusions.
- [ ] After import, sign in with GitHub, verify the owner’s production Auth subject and enable only that smoke exception. Test both legacy hosts, public and unlisted links, disposable save, fork, upload, [candidate media](release.md#pre-dns-media-check), rendering and deletion. Verify persistence and review errors.
- [ ] With DNS approval, switch the apex, www and media hosts. Preserve mail records. Verify TLS, redirects, legacy links and a disposable authenticated save over public DNS. Remove the smoke exception, redeploy and confirm it is gone.
- [ ] Obtain separate approval to enable public writes. Record the first real write and monitor errors. Before retiring v1, verify that traffic has moved and the final export is recoverable. Review the backup decision and obtain separate retirement approval.

## Forward-only recovery

Once v1 writes are frozen, leave v1 read-only. Preserve the export, import receipts and all acknowledged v2 writes. If checks fail, hold the next cutover step, diagnose the issue, test a fix and repeat the affected checks. Keep routing on v2 once switched. Follow the [recovery runbook](release.md#forward-only-recovery) and obtain the owner's approval before opening writes.
