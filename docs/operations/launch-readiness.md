# Pixi Playground v2 launch checklist

**Status** — Staging verification is in progress. No production cutover is scheduled. Production deployment, the write freeze, DNS cutover, opening writes and v1 retirement each await owner approval.

Choose the integrated commit and refresh the evidence below. Check credential and artifact expiry before scheduling acceptance.

| Decision | Record when known |
| --- | --- |
| Final candidate SHA, CI run, full staging run and manifest digest | Pending |
| Acceptance handoff and any owner-approved exceptions | Pending |
| Production tag, deployment receipt and approver | Pending |
| Read-only window, time zone, rollback deadline and decision owner | Pending |
| Final backup, reconciliation and production smoke receipts | Pending |
| DNS switch, first real v2 write and retirement approval | Pending |

Check off work with a date, environment and evidence reference. Reopen affected checks when the candidate or environment changes. Keep secrets, backups and per-record evidence off GitHub.

## Last tested build

These results describe [`b79c842`](https://github.com/englercj/playground/commit/b79c842619c0d57fdf359251c0067346d43ae6c4). Record the final acceptance decision separately above.

- [CI](https://github.com/englercj/playground/actions/runs/48947219195) and [full staging](https://github.com/englercj/playground/actions/runs/48947700745) passed. All 56 files matched the local package. Manifest SHA-256 was `b3385c5941eb81d524931f2f9805ba53b1e3fe0f3757f8a6ef08c54a3c2b8b4c`.
- Local Chrome and Chrome against staging each recorded 53 passes and five desktop-only skips at phone width. Attended GitHub and physical Pixel tests remain open on this build.
- The local rehearsal reconciled 17,676 playgrounds (17,352 public, 324 unlisted, all unowned), verified 723 public pages and matched 12 playback samples to v1. The aggregate source digest was `4e7181bcc86922ed90ab924713c35dd7fe789bbdfcc7e53820cb479c0d560dcb`.
- The [runtime audit](../../migration/README.md#legacy-playback) counted 5,848 matching CDN builds, 1,976 changed files, 59 unavailable builds, 9,103 unresolved relative selectors, 683 external HTTPS runtimes and seven mixed-content URLs across imported playgrounds. Only sampled programs were replayed.
- Earlier measurements on `8a607f9` covered GitHub ownership and the Pixel 10 Pro XL over Wi-Fi (median cold 1,789 ms, warm 1,570 ms, edit 645 ms). The delivery probe on `0d7eea7` observed MISS then HIT with zero Function calls or SQL statements. Recheck these on the accepted build.

## 1. Accept the final candidate

- [ ] Check [staging credentials](release.md) before redeploying. The recorded deploy and purge tokens expire January 9, 2027 UTC. The release archives for `b79c842` expire February 10, 2027 UTC. Confirm availability for the selected run.
- [ ] Confirm a clean integrated commit, successful hosted checks and full staging deployment. Compare every file and digest with a clean local package. Remove temporary branches and worktrees, retaining `release/v1.x`.
- [ ] Run Chrome locally and against staging. Record desktop, phone viewport and skipped cases separately.
- [ ] Run [attended acceptance](../../api/acceptance/README.md) with synthetic data and owner-assisted GitHub sign-in. Edit both files, save, reopen signed out, save again and verify replacement. Check foreign-owner denial, visibility, fork, competing claims and deletion.
- [ ] Prove the cold snapshot reads storage without Function or SQL activity, verify positive controls and repeat for a CDN hit. Check guest persistence, cross-environment token rejection, failed publication, the largest legacy file and the 5 MiB upload limit.
- [ ] Ask for the USB-connected Pixel 10 Pro XL. Record network, Chrome version, cold, warm and edit-to-frame samples on staging.
- [ ] Repeat the [full local rehearsal and playback comparison](../../migration/README.md). Reconcile every record, snapshot and gallery page. Compare unresolved dependencies with v1 and investigate new regressions. Audit v1 API traffic before removing read paths.
- [ ] Generate the [release evidence handoff](release-evidence.md). Record original measurement commits and reasons for any valid reuse. Review gaps and owner decisions before selecting a tag.

## 2. Prepare production

The December 12 review found an unprotected production branch with the runtime role. The migration role, production Auth, Playground Function, candidate and media DNS records, GitHub production environment and tag ruleset were absent. Recheck live state using the [operator procedure](operator-secrets.md).

- [ ] Verify production branch protection, runtime and migration grants, storage buckets, snapshot publisher, reader credentials and scoped Cloudflare deployment and purge tokens.
- [ ] Enable production Auth. Register a separate GitHub application with the exact production callback ending in `/callback/github`. Trust the candidate and canonical origins.
- [ ] Configure the GitHub `production` environment, required reviewers, protected `v2.*` tags and [deployment bindings](release.md). Keep `PUBLIC_ROUTING_ENABLED` and `PUBLIC_WRITES_ENABLED` false. Restrict the smoke exception to a verified disposable identity.
- [ ] Resolve media testing before the DNS switch. Candidate uploads return URLs on `media.pixiplayground.com`, while the first deployment binds only the candidate hosts. Verify how the browser will reach those URLs.
- [ ] Estimate the read-only window using measured hosted transfer and verification times with synthetic data on an isolated target. Include backup, restore, reconciliation, smoke tests and rollback time. Check actual database, compute, storage, egress and Worker usage against current provider allowances. Agree on the window and abort criteria with the owner.

## 3. Coordinate cutover

Follow the [promotion commands](release.md#production-promotion) and [frozen import procedure](../../migration/README.md#production-freeze-and-rollback). Record each approval and result above.

- [ ] With approval, sign the release tag at the accepted SHA and promote the matching staging artifacts to the candidate hosts. Save the existing web DNS records, proxy flags and TTLs.
- [ ] Confirm empty target tables and snapshot/feed prefixes. **Defer signed-in app tests until after import.** Even opening My Playgrounds can create an account and block the importer.
- [ ] With freeze approval, drain v1 POST and PUT requests including direct origin access. Keep reads available. Take a fresh consistent backup, checksum it, retain an independent copy and verify restoration.
- [ ] Verify the extracted release against the accepted commit. Import the final dump, reconcile every record and visibility count, verify all snapshots and the default feed, and record exceptions, storage usage and elapsed time.
- [ ] Test both legacy hosts, public and unlisted links, GitHub sign-in, disposable save, fork, upload, rendering and deletion on production. Confirm persisted results and review errors.
- [ ] With DNS approval, switch the apex, www and media hosts. Preserve mail records. Verify TLS, redirects, legacy links and a disposable authenticated save over public DNS.
- [ ] Obtain separate approval to enable public writes. Record the first real write and monitor errors. Retire v1 only after the owner confirms traffic has moved and the independent backup is recoverable.

## Rollback decision

**Before the first real v2 write**, keep writes closed, preserve failure evidence, restore the recorded v1 routing if needed, verify v1 and reopen its writes with the owner. Retry with an empty target and a fresh freeze and backup.

**After the first real v2 write**, close writes while investigating and keep PostgreSQL authoritative. Preserve acknowledged writes and repair forward. The first launch has no previous compatible production v2 release. See the [rollback runbook](release.md#rollback).
