# Reproduce the staging handoff

Run the tools from the repo root with the Node version in `.node-version`. They use Node built-ins. Fetching the archives also requires an authenticated GitHub CLI with Actions read access. An archived candidate can be audited from a newer tooling checkout by passing its full SHA explicitly. `npm run release:verify` still requires a package from the current HEAD.

## Fetch and compare

Use a fresh directory for each download and report. Set `$sha`, `$ci` and `$stagingRun` to the candidate and successful run IDs identified in the [release runbook](release.md). Keep the original independent local package built with the pinned toolchain using `npm run build`, `npm run release:pack` and `npm run release:verify` in a clean checkout.

```powershell
$repository = gh repo view --json nameWithOwner --jq .nameWithOwner
$work = ".local/evidence/$sha-$([DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ'))"
New-Item -ItemType Directory -Path $work | Out-Null
node scripts/release/fetch-runs.mjs $repository $ci $stagingRun "$work/downloads"
node scripts/release/compare.mjs $sha release "$work/downloads/ci" "$work/downloads/staging"
```

The fetch saves the two extracted releases, full deployment receipt, run URLs, attempts and GitHub-reported archive SHA-256 digests. Preserve the downloads while GitHub's artifacts are available. Compare verifies each physical file against its manifest and compares the manifest bytes across all three copies. ZIP digests can differ when identical files are repackaged. A fourth release directory as the last argument compares an earlier measurement commit's entire payload and migration version. A change in environment, observer or test conditions can require a new measurement even with identical release bytes.

## Generate the handoff

Write `input.json` in `$work`. Paths resolve relative to that file. The following shows a same-commit candidate. Replace the placeholders with the actual SHA, paths and commands executed. Use the browser JSON emitted by Playwright and the unedited outputs from the attended, physical phone and migration harnesses. Browser reports do not embed the tested SHA or origin, so record both when collecting them. Retain skipped counts and qualifications. Supply commands free of credentials. The report belongs with the restricted operator evidence.

```json
{
  "commit": "<40-character integrated main SHA>",
  "local": "../../../release",
  "downloads": "downloads",
  "checks": {
    "localBrowser": {
      "path": "local-browser.json",
      "commit": "<SHA tested on loopback>",
      "command": "npm run test:browser"
    },
    "stagingBrowser": {
      "path": "staging-browser.json",
      "commit": "<SHA served by staging during the run>",
      "command": "$env:SMOKE_ORIGIN='https://staging.pixiplayground.com'; npm run test:browser"
    },
    "attended": {
      "path": "attended.json",
      "command": "<operator wrapper invocation from api/acceptance/README.md>"
    },
    "phone": {
      "path": "phone.json",
      "command": "node scripts/release/phone.mjs <tested-SHA> SyntheticOwnerV2 <recorded-network>"
    },
    "migration": {
      "path": "<restricted full rehearsal directory containing playback/playback.json>",
      "command": "<frozen rehearsal and playback commands actually run>"
    }
  }
}
```

For earlier measurements add top-level `prior` (the earlier extracted release directory) and `priorReason` (which changes were reviewed and why the named checks still apply). Keep each check's original commit. For an additional signed-out provider probe add `checks.delivery` with its JSON path and command. Store supplemental visual, ownership, quota or cleanup receipts alongside the handoff as applicable.

```powershell
node scripts/release/evidence.mjs "$work/input.json" "$work/report"
```

Exit 0 means that the supplied receipts cover the five listed environments. Exit 2 writes a partial handoff naming the missing environments. An invalid supplied receipt, run, digest or prior comparison fails the command. The JSON retains archive digests, receipt hashes, qualifications, individual phone samples, migration counts and commands. The Markdown summarizes the same observations. Review the scope of each check and any additional launch gates before promotion. Production coordination and forward recovery follow the [release runbook](release.md#production-promotion).
