# PixiJS versions and external scripts

**Files → Runtime & scripts** selects a PixiJS release. The starter pins 8.23.0. New releases appear through jsDelivr metadata without an application release. The picker starts at 4.0.3. Module projects prefer an ES module and can use a global browser build. Classic projects require a global build. Apply verifies the file against the release SHA-256 and saves the exact version, path and digest in the draft. A failed selection preserves the previous runtime. Switching major versions can require source changes.

Enter an HTTPS URL under **External scripts** and press Enter or select **Add script**. Preview runs these classic scripts in list order after Pixi. Existing saved package locks remain readable. Adding a script grants its site access when you apply the change. Existing scripts on a newly opened page require approval in the inline **Network permissions** list. Adding a site manually also allows requests to that HTTPS origin. Neither grant persists across reloads. See [Runtime and scripts](editor-interactions.md#runtime-and-scripts).

## Editor declarations

Desktop Monaco loads declaration files for the active release. The phone editor uses a plain text field.

| Release | Declaration source |
| --- | --- |
| v4 | The picker uses the DefinitelyTyped 4.8.9 fallback. Older point releases can differ. |
| v5 | The release's pixi.js.d.ts file |
| v6 and v7 | The release's entry file and matching @pixi package declarations |
| v8 and later | The distribution declaration bundle when present, otherwise the package declaration tree |

The loader verifies declarations against their digests, preserves paths for TypeScript resolution and discards stale results on a version change. Missing declarations do not block preview. Classic runtimes use the version from the resolved release or selector to request declarations from jsDelivr. Custom runtimes and third-party package types have no completeness guarantee.

## Historical builds

Use only jsDelivr for official Pixi builds. The [migration guide](../../migration/README.md) explains the audit files. Of 249 distinct original hashes, 164 map to identical files and 78 to different browser files for the requested version. Seven lack an available browser build. Some selectors also lack an original hash. Preserve source and selector even if no build can be selected. The runner reports the missing runtime and still attempts the source. Never publish the v1 comparison cache. Verify selected files by their own SHA-256 and compare playback with the release/v1.x worktree.

## Verification

Run the browser suite against a local build. To check real browser files, declarations and F12 navigation across major versions, run the following in PowerShell.

```powershell
$env:PIXI_TEST_LIVE_CDN = '1'
try { npm run test:browser -- --project desktop --grep "switching Pixi|select and reopen" --timeout 180000 }
finally { Remove-Item Env:PIXI_TEST_LIVE_CDN }
```
