# Adding a package to the supported catalog

The bundled catalog has one entry, the exact modern Pixi runtime and editor declarations used by the starter. Runtime & packages also discovers PixiJS versions on jsDelivr, starting at 4.0.3, the oldest explicit release found in the frozen migration inventory. The picker pins and verifies the SHA-256 of the selected standalone npm browser build. Older global builds work with classic projects and module imports. CDN selections do not use the bundled version’s editor declarations. The legacy loader serves imported playgrounds separately. Authors can already try other browser libraries through exact-version npm or External URL. Adding a catalog entry means the project will distribute a tested browser build and matching editor declarations and keep existing saved pins playable.

## Prepare the contribution

1. Open a pull request with a small playground showing what authors use the package for. Include its public import name, exact upstream version, browser export, supported Pixi version and any peer dependencies. For a plugin, first try the playground through the existing npm or URL flow. Describe what first-party support would add, such as reliable playback or matching editor types.
2. Add a versioned pack definition alongside the Pixi definition, the transitive dependency lockfile, the declaration entry and the playground as a test fixture. Build the browser entry without install hooks. Map any Pixi peer to the selected runtime so the plugin and playground share one Pixi instance. Check the licenses and redistribution terms for JavaScript, declarations and any bundled assets, and include the required notices.
3. Have GitHub Actions build from the lockfile, record the JavaScript and type artifact sizes and digests, and run the fixture for each advertised Pixi version. Import the package by its public name, exercise a visibly rendered feature in the sandbox and check completion and go-to-definition for that same API in Monaco. For a plugin, exercise it on an object created by the starter's Pixi instance. Keep candidate entries in test fixtures until accepted for release.

## Publish and verify

Deploy the candidate through the ordinary staging release. Publish its JavaScript, declarations and notices at immutable, versioned artifact URLs before exposing the picker entry. The entry identifies the supported runtime, import name, exact version and artifact digests. Build and serve these static files through the existing release pipeline. Selecting a pack in the editor only fetches the published artifacts. [Release workflow](neon-platform.md#release)

In staging, add the pack through **Files → Runtime & packages → Add dependency → Catalog**, apply it and run the fixture. Save the playground, reopen its shared link signed out, then fork it and verify that both copies resolve the same locked artifacts. Check that an incompatible runtime cannot select the pack and that a failed integrity check leaves the previous working selection intact. Promote the same tested artifacts and catalog entry to production.

## Upgrade or withdraw an entry

Treat an upgrade as a new pin. Update the definition and lockfile, repeat the checks, and reopen a fixture saved with the previous pin. Existing projects keep their recorded version when the picker offers a newer one. To withdraw a faulty release, remove it from new selections and retain the immutable artifacts referenced by saved playgrounds. Publish a corrected build under a new pin. [Resolver and failure behavior](editor-interactions.md#runtime-and-packages)
