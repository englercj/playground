# PixiJS versions and external scripts

**Files → Runtime & scripts** selects a PixiJS release. The starter pins 8.23.0. New releases appear through jsDelivr metadata without an application release. The picker starts at 4.0.3. Module projects prefer an ES module and can use a global browser build. Classic projects require a global build. Apply verifies the file against the release SHA-256 and saves the exact version, path and digest in the draft. A failed selection preserves the previous runtime. Switching major versions can require source changes.

Enter an HTTPS URL under **External scripts** and press Enter or select **Add script**. Preview runs these classic scripts in list order after Pixi. Existing saved package locks remain readable. Opening and reloading a shared playground automatically runs its scripts in the sandbox. Browser cross-origin rules still apply. See the [version picker](../web/src/pixi-versions.ts) and [preview runner](../runner/src/bootstrap.ts).

## Gallery previews and FPS

After a 1.5-second desktop hover, a tile runs the same scripts and allows the same HTTPS requests as the editor. It uses an isolated, non-interactive frame and falls back to the still image if starting or running fails. Press Escape or move away to stop it.

Hover previews, saved thumbnails and the [migration backfill](operations/thumbnails.md) start the playground at 1280 × 720 CSS pixels. Saving runs a short-lived copy in a separate sandbox so the live editor keeps its size and state. This can reload external scripts and assets. Responsive canvases fill the tile. Explicit sizes keep their proportions, centered with padding where needed. Thumbnails are downsampled to 640 × 360 PNGs. Open the playground to see additional canvases and HTML. Touch and reduced-motion layouts keep the still image.

The editor observes Pixi renderer calls for both classic scripts and modules. FPS counts display intervals with a completed render to the first attached canvas. Multiple draws per interval count once. The meter appears only after a measurable render and falls to zero when rendering stops.

## Editor declarations

Desktop Monaco loads declaration files for the active release. The touch editor highlights JavaScript, TypeScript, CSS and JSON in a separate layer beneath a native text field. Use Files to open a file and the scrollable tabs in Code to switch between open files. Each open file keeps its own selection and undo history.

| Release | Declaration source |
| --- | --- |
| v4 | The picker uses the DefinitelyTyped 4.8.9 fallback. Older point releases can differ. |
| v5 | The release's pixi.js.d.ts file |
| v6 and v7 | The release's entry file and matching @pixi package declarations |
| v8 and later | The distribution declaration bundle when present, otherwise the package declaration tree |

The loader verifies declarations against their digests, preserves paths for TypeScript resolution and discards stale results on a version change. Missing declarations do not block preview. Classic runtimes use the version from the resolved release or selector to request declarations from jsDelivr. Custom runtimes and third-party package types have no completeness guarantee.

## Historical builds

Use only jsDelivr for official Pixi builds. The [migration guide](../migration/README.md) explains the audit files. Of 249 distinct original hashes, 164 map to identical files and 78 to different browser files for the requested version. Seven lack an available browser build. Some selectors also lack an original hash. Preserve source and selector even if no build can be selected. The runner reports the missing runtime and still attempts the source. Never publish the v1 comparison cache. Verify selected files by their own SHA-256 and compare playback with the release/v1.x worktree.

## Verification

From the repository root, follow the [browser test setup](../README.md#check-a-change). To check real browser files, declarations and F12 navigation across major versions, run the following in PowerShell.

```powershell
$env:PIXI_TEST_LIVE_CDN = '1'
try { npm run test:browser -- --project desktop --grep "switching Pixi|select and reopen" --timeout 180000 }
finally { Remove-Item Env:PIXI_TEST_LIVE_CDN }
```
