# A smaller v2 launch

**Design review · December 7, 2026.** I would spend the first implementation effort on the editor, the isolated preview and opening someone else’s playground. One Neon project with staging and production branches is settled, and ZIP export is deferred in full. Inline JSONB is the launch storage model. Revision history is deferred. Browser-side library filtering and sorting, SQL-backed public discovery queries, and migration from a frozen dump are settled.

The November 30–December 6 trace had **166 origin responses eligible for a DB lookup**. The November 7–December 6 database check showed **12 creations**. The measured archive contained **17,675 projects**. That combination favors simple writes and a verifiable bulk import while giving frequently opened public links a cheap read path. The trace predates v2 accounts, uploads and Discover. [Traffic and archive measurements](production-sizing.md)

## Settled launch choices

| Priority | Launch choice | What it removes and when to revisit |
| --- | --- | --- |
| 1. Store one editable document per playground (settled) | Put the full text of each source file keyed by its project path, empty folders, runtime and settings in JSONB on the playground row. Keep searchable metadata, owner, slug and parent ID as columns. Keep uploaded binaries in object storage with project-to-asset references. Save replaces the document. A fork copies the document and shares its existing asset references. Publish the same viewer-independent snapshot at the fixed share URL. | Removes the head FK, revision table, per-file joins and source-blob cleanup. Identical source in different playgrounds takes extra space. The rehearsal measured **79.27 MiB inline versus 58.18 MiB shared** at import. Both layouts included revision rows, so the final single-row schema still needs a size measurement. Measure the full import in the restricted local rehearsal and test a synthetic oversized edit on staging. Revisit file deduplication if actual storage or whole-document writes become material. [Storage rehearsal](production-sizing.md#measured-postgresql-storage) |
| 2. Use one staging environment (settled) | Have Actions build and test PRs against disposable local dependencies. Deploy release candidates to the shared staging branch in the production Neon project with synthetic data. Test the real GitHub callback, upload and CDN routes there, then promote the tested build to production. | Removes per-PR Neon branches, callback lists, preview secrets and teardown. Shared staging serves one candidate at a time. Production deployment remains a separate release action. [Current release plan](neon-platform.md#release) |
| 3. Use the 200-project cap to simplify My playgrounds and quotas | Return the signed-in account’s summaries once. Filter and sort them in the browser. Store the current project-data and upload byte totals per project. Under the existing account-row lock, count owned projects and sum their byte totals when checking a write. Apply the same logical byte rules for forks and duplicate assets. | Removes private search and cursor handling and three mutable account counters. The response contains titles, small metadata and still URLs. Fetch bodies only on open. Test a full library and concurrent writes near 50 MiB. Keep server pagination for Discover, which can contain the entire archive. [Account limits](architecture.md#account-limits) |
| 4. Keep public search ordinary | Keep the published default Discover feed, fixed share snapshots and immutable media URLs. Run public text search on Enter or Search. Tags and pagination act immediately on the submitted query. Typing alone sends zero requests. Use parameterized SQL for filtered discovery and public creator pages. Apply visibility filters in SQL before counting or paging. Test the archive with case-insensitive title, description, byline and tag matching. | Avoids a cross-table search index and tracking every filtered list URL for purges. Serve these secondary queries uncached so new requests see unlisting immediately. That can wake Neon on a search. Add indexing or a short shared cache only if measured latency, request volume or compute warrants it. The earlier replay showed that querying the DB on *every site entry* could matter substantially. [Wake-time scenarios](production-sizing.md#how-often-would-neon-be-awake) |
| 5. Migrate once from a frozen dump | Rehearse the full import into an empty target. Time the complete path, including writing every share snapshot. Announce a read-only window sized from that rehearsal, freeze v1 writes, then repeat the same import and checks. On a failed rehearsal, start again with a fresh target. | Removes binlog replay, changed-child tracking and a resumable live migration. Keep the frozen backup, full slug/content/visibility comparison, non-ASCII checks, oversized imports and tests of both legacy hosts. Schedule the freeze after measuring the full run. [Cutover plan](migration.md#rehearsal-and-cutover) |

## What goes into the JSONB document

Each value in `files` is the actual editable text. For example, this abbreviated document is enough to reopen both files:

```json
{
  "schemaVersion": 1,
  "entry": "src/main.ts",
  "files": {
    "src/main.ts": "import { speed } from './config';\nconsole.log(speed);\n",
    "src/config.ts": "export const speed = 2;\n"
  },
  "directories": ["src", "effects"]
}
```

Runtime pins, settings and dependency declarations belong in the document too. Uploaded image bytes live in object storage, with attachment IDs and asset references for the project. Computing a digest for verification or counting distinct source bytes does not require a file-content table. [Launch schema](architecture.md#persistence-and-relationships)

**Adding history later.** Keep the current project document on the playground row. When history is introduced, seed a revision table with each current document as its first snapshot. On subsequent saves, append an immutable copy and advance the current document in one database transaction. Include any title or settings that should be restorable and retain the attachment references for that revision, so deleting an image from the current project cannot break an older one. Decide retention and quota rules when adding the feature. Existing share URLs can keep serving the current version. Edits overwritten before history starts cannot be reconstructed from the current row.

## Editor work worth narrowing

**ZIP export is deferred in full.** The browser still compiles and runs the live preview.

**Runtime and packages.** Keep all three approved entry points: catalog, exact-version npm, and external module or classic-script URL. The launch catalog contains exactly one entry, the pinned modern Pixi preset. Authors can already add other packages via npm or URL. Use the [catalog contribution guide](catalog.md) for later promotions. Keep the classic loader for migrated demos. For npm and URL dependencies, store the selected entry and name or script order. Treat remote dependency graphs as network-dependent. Supply matching Monaco declarations for supported packs; resolving community-package types can be best effort. This limits ongoing compatibility testing without making authors wait for a maintainer to approve a package. [Runtime contract](editor-interactions.md#runtime-and-packages)

**File-and-line links are settled.** Share can copy the canonical playground URL with a fragment identifying the saved file and one-based line. A phone opens Code at that location. Every location in a project uses the same cached snapshot. [Link behavior](editor-interactions.md#file-and-line-links)

**FPS, console and mobile.** Ship actual rendered FPS for the supported modern Pixi runtime. Use the existing clearly labeled fallback for custom or legacy runtimes until a second adapter is justified. Keep the graph and bounded, source-linked console. Use one file tree and editor state across desktop and mobile, with the planned plain-text editing fallback where needed. Traffic has little bearing on whether one playground floods the console or whether unsaved text survives switching tabs. [Preview instrumentation](architecture.md#preview-fps-and-console-transport) · [Mobile editor](design.md#mobile-editor)

**Uploads and stills.** Accept each allowlisted file independently up to 5 MiB. A JSON upload is an opaque file. Authors supply any image references themselves. For gallery art, keep thumbnail capture on an explicit owner save and the planned placeholder for imports or failed captures. Live hover and a thumbnail backfill can wait. [Uploads](editor-interactions.md#uploads) · [Gallery design](design.md#discover)

## First implementation slice

Prove one multi-file guest playground can run, sign in, save and reopen anonymously through the CDN. Then fork it, edit one copy, and delete the parent while a fork still uses its texture. Use that slice to check ownership, the 200-project and 50 MiB limits, independent fork contents and credential-free reads. Keep guest upload gating, sandbox isolation, first-come claims and exact legacy redirects. Each protects a promise made to an individual user regardless of traffic.

Deliver the preview performance changes in this slice. Start fetching the snapshot and preparing the build worker in parallel. Let the preview run independently of Monaco, load the mobile editor on opening Code, and keep the editor, compiler and Pixi out of Discover and creator-page downloads. Reuse the modern project's esbuild context across edits. [Build and startup](architecture.md#preview-startup-and-incremental-builds)

Instrument both timings in the first slice. At final staging acceptance, use the owner’s USB-connected Pixel 10 Pro XL and the staging build and the same small saved two-file playground with a visible color constant in its imported helper. Record the device, browser version, build, network conditions and cache state. For each case collect three runs and report the individual milliseconds and median.

| Measurement | Start and finish |
| --- | --- |
| Shared link → first Pixi frame | Open the ordinary signed-out link in a fresh tab. Time from navigation start until the pinned Pixi adapter reports its first completed on-screen render. Run with the browser cache cold and again with it warm. A still image or runner-ready event does not count. |
| Source edit → updated Pixi frame | With Live enabled and the project warm, edit the color in Code. Time from that input event through the 300 ms debounce and incremental build to the first rendered frame for that edit generation. Have the test switch immediately to Preview after the input so a hidden canvas or manual tab-switch delay cannot dominate the result. Confirm the changed color. |

Use the shell's monotonic clock for the start and receipt of the runner's first-frame message. Tag it with the generation so the old scene cannot finish the measurement. Record the timings in the slice's staging results as a baseline. Check a fresh Discover and creator-page network trace for zero Monaco, compiler or Pixi downloads.

The migration window can wait for a timed rehearsal. See [cutover timing](exploration.md#cutover-timing).
