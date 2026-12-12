# PixiJS versions and external scripts

**Files → Runtime & packages** selects a PixiJS release. The starter pins 8.23.0. New releases appear through jsDelivr metadata without an application release. The picker starts at 4.0.3. Module projects prefer an ES module and can use a global browser build. Classic projects require a global build. Apply verifies the file against the release SHA-256 and saves the exact version, path and digest in the draft. A failed selection preserves the previous runtime. Switching major versions can require source changes.

**Add external script** offers exact-version npm via esm.sh, an HTTPS ES module with an import name, or an ordered classic script. Classic playgrounds accept only classic scripts. Existing catalog locks remain readable for compatibility. There is no catalog to maintain for new libraries. The preview asks each viewer before contacting external sites. See [runtime and packages](editor-interactions.md#runtime-and-packages).

## Editor declarations

Desktop Monaco loads declaration files for the active release. The phone editor uses a plain text field.

| Release | Declaration source |
| --- | --- |
| v4 | The picker uses the DefinitelyTyped 4.8.9 fallback. Older point releases can differ. |
| v5 | The release's pixi.js.d.ts file |
| v6 and v7 | The release's entry file and matching @pixi package declarations |
| v8 and later | The distribution declaration bundle when present, otherwise the package declaration tree |

The loader verifies declarations against their digests, preserves paths for TypeScript resolution and discards stale results on a version change. Missing declarations do not block preview. The [legacy loader](../../migration/README.md) retains pinned historical definitions when available. Custom runtimes and third-party package types have no completeness guarantee.

## Historical builds

The importer keeps each original selector and pinned digest. The preview maps known identical files through [legacy-cdn.json](../../migration/legacy-cdn.json). Only verified historical builds without a matching jsDelivr file ship with the app. The starter and version picker always fetch their Pixi library from jsDelivr. For a new historical mapping, verify the exact file against [legacy-pins.json](../../migration/legacy-pins.json) before recording its version and path. Compare playback with the release/v1.x worktree.

## Verification

Run the browser suite against a local build. To check real browser files, declarations and F12 navigation across major versions, run the following in PowerShell.

```powershell
$env:PIXI_TEST_LIVE_CDN = '1'
try { npm run test:browser -- --project desktop --grep "switching Pixi|select and reopen" --timeout 180000 }
finally { Remove-Item Env:PIXI_TEST_LIVE_CDN }
```
