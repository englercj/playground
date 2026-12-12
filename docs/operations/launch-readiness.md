# Pixi Playground v2 launch checklist

**On hold as of December 11, 2026.** The owner has more changes planned. V1 remains live. Production deployment, the write freeze, DNS cutover, opening writes and v1 retirement each await owner approval.

**Resume here.** Finish the remaining changes on `main`, choose the integrated commit and refresh the evidence below. Check credential and artifact expiry before scheduling acceptance. Candidate testing and production preparation can proceed in parallel once the owner resumes launch work.

| Decision | Record when known |
| --- | --- |
| Final candidate SHA, CI run, full staging run and manifest digest | Pending |
| Acceptance handoff and any owner-approved exceptions | Pending |
| Production tag, deployment receipt and approver | Pending |
| Read-only window, time zone, rollback deadline and decision owner | Pending |
| Final backup, reconciliation and production smoke receipts | Pending |
| DNS switch, first real v2 write and retirement approval | Pending |

Check off work with a date, environment and evidence reference. Reopen affected checks when the candidate or environment changes. Keep secrets, backups and per-record evidence off GitHub.

## December 11 baseline

The reviewed staging commit was [`87ef314`](https://github.com/englercj/playground/commit/87ef3147f8d688ec472bc41bcbe144ae68f66375). Use these results for comparison when selecting the final candidate.

| Check | Evidence |
| --- | --- |
| Integrated release | Clean `main` matched GitHub and staging. [CI](https://github.com/englercj/playground/actions/runs/48887863864) and [full staging deployment](https://github.com/englercj/playground/actions/runs/48888624414) passed. All 344 local, CI and staging files matched. |
| Manifest SHA-256 | `7c3bde6b7c1801d1faffa034dc7947d4bff77a04fcc53597e33f08d96221a175` |
| Chrome | Local and hosted staging each recorded 41 passes and three desktop-only skips in the phone viewport. See `.local/evidence/87ef314-copy/report/handoff.md` on the operator workstation. |
| Earlier staging acceptance | GitHub save, signed-out reopen, ownership checks and replacement passed on `8a607f9`. The delivery probe on `0d7eea7` confirmed MISS then HIT with zero Function calls and SQL statements. |
| Earlier Pixel 10 Pro XL | On `8a607f9` over Wi-Fi, median time to frame was 1,789 ms cold, 1,570 ms warm and 645 ms after edits including debounce. |
| Earlier local rehearsal | On `8a607f9`, all 17,676 playgrounds reconciled in 42.6 seconds locally. 17,352 public, 324 unlisted, zero unmapped, zero assigned owners. All 723 public pages checked. Hosted publication time remains unknown. |
| Earlier compatibility before the jsDelivr switch | 7,867 mirrored runtimes, 9,103 unresolved relative selectors, 699 external HTTPS and seven mixed-content URLs. These describe dependency availability. Representative playback matched v1. Individual playgrounds may still need repairs. |

The earlier report is at `.local/evidence/tooling-verification-0d7eea7/clean-report/handoff.md`. The deployed files changed since those measurements. The December 11 candidate still lacks attended, physical-device and full rehearsal evidence for its own release.

## 1. Accept the final candidate

- [ ] Check [staging credentials](release.md) before redeploying. The recorded deploy and purge tokens expire January 9, 2027 UTC. The baseline staging release artifact expires February 9, 2027 UTC. Confirm availability for the selected run.
- [ ] Confirm a clean integrated commit, successful hosted checks and full staging deployment. Compare every file and digest with a clean local package. Remove temporary branches and worktrees, retaining `release/v1.x`.
- [ ] Run Chrome locally and against staging. Record desktop, phone viewport and skipped cases separately.
- [ ] Run [attended acceptance](../../api/acceptance/README.md) with synthetic data and owner-assisted GitHub sign-in. Edit both files, save, reopen signed out, save again and verify replacement. Check foreign-owner denial, visibility, fork, competing claims and deletion.
- [ ] Prove the cold snapshot reads storage without Function or SQL activity, verify positive controls and repeat for a CDN hit. Check guest persistence, cross-environment token rejection, failed publication, the largest legacy file and the 5 MiB upload limit.
- [ ] Ask for the USB-connected Pixel 10 Pro XL. Record network, Chrome version, cold, warm and edit-to-frame samples on staging.
- [ ] Repeat the [full local rehearsal and playback comparison](../../migration/README.md). Reconcile every record, snapshot and gallery page. Compare unresolved dependencies with v1 and investigate new regressions. Audit v1 API traffic before removing read paths.
- [ ] Generate the [release evidence handoff](release-evidence.md). Record original measurement commits and reasons for any valid reuse. Review gaps and owner decisions before selecting a tag.

## 2. Prepare production

At review, the production branch and runtime role existed. Production Auth, the Playground Function, candidate hostnames, GitHub production environment and release tag ruleset were absent. Recheck live state using the [operator procedure](operator-secrets.md).

- [ ] Verify production branch protection, runtime and migration grants, storage buckets, snapshot publisher, reader credentials and scoped Cloudflare deployment and purge tokens.
- [ ] Enable production Auth. Register a separate GitHub application with the exact production callback ending in `/callback/github`. Trust the candidate and canonical origins.
- [ ] Configure the GitHub `production` environment, required reviewers, protected `v2.*` tags and [deployment bindings](release.md). Keep `PUBLIC_ROUTING_ENABLED` and `PUBLIC_WRITES_ENABLED` false. Restrict the smoke exception to a verified disposable identity.
- [ ] Resolve media testing before the DNS switch. Candidate uploads return URLs on `media.pixiplayground.com`, while the first deployment binds only the candidate hosts. Verify how the browser will reach those URLs.
- [ ] Estimate the read-only window using measured hosted transfer and verification times with synthetic data on an isolated target. Include backup, restore, reconciliation, smoke tests and rollback time. Agree on the window and abort criteria with the owner.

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
