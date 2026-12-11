# Pixi Playground v2

**Neon selected for v2 · December 7, 2026 · visual direction accepted, editor refinements in review**

Open a link, see a Pixi scene, change a line, see what happens. That short loop is the part of v1 to keep. V2 adds a project behind the canvas so a playground can grow into several files and belong to the person who saves it. Visitors can still experiment before creating an account.

| Review first | What to look for |
| --- | --- |
| [Implementation handoff and goal prompt](implementation.md) | Build order, milestone acceptance checks, staging and phone evidence, migration rehearsal and owner cutover |
| [Low-traffic launch review](launch-scope.md) | Settled implementation choices, storage measurements and final Pixel benchmarks |
| [Design and page mockups](design.md) | [Bunny master](brand/pixel-bunny.png), [mobile Code](mockups/mobile-code.png), [mobile Files](mockups/mobile-files.png), [file management](design.md#adding-and-removing-files-and-folders), preview tools and [account meters](mockups/library.png) |
| [Editor interactions and mockup review](editor-interactions.md) | Owner title, claim entry, uploads, runtime selection and acceptance criteria for the visible controls |
| [Catalog contribution guide](catalog.md) | Propose, test, publish and maintain a supported browser pack |
| [Architecture](architecture.md) | Browser runtime, trust boundaries, request flows, project format, database and release pipeline |
| [Neon implementation and operations](neon-platform.md) | Production and staging environments, credentials, gallery publication, release and free-tier acceptance |
| [Provider costs and launch decisions](exploration.md) | Comparable workloads, free-tier limits, settled choices and [cutover timing](exploration.md#cutover-timing) |
| [Production storage and wake-time measurements](production-sizing.md) | Full MySQL archive scan, measured PostgreSQL layouts, duplicate sources and a Cloudflare request replay |
| [Migration and cutover](migration.md) | MySQL field mapping, legacy runtime, first-come claims, reconciliation and rollback |

## What changes for people

| Journey | Launch behavior | Acceptance example |
| --- | --- | --- |
| Try a playground | Both new and shared projects start their preview automatically. Typing updates the preview. Preview FPS and its recent graph sit above the canvas. An expandable console links errors to source. Guest source files and settings use best-effort browser storage. Uploads prompts guests to sign in. | Create a second source file without signing in, run it and edit it locally. |
| Build a small app | A Pixi-only launch catalog with one pinned modern runtime, JS/TS files, JSON, CSS, relative imports, browser-compatible npm or external URL dependencies, managed assets and available Monaco declarations. | Import a helper and uploaded texture, navigate to its definition, reopen the saved link and see the same scene. |
| Own and share | New projects default to Public. Visibility is editable in settings before and after Save. Sign in with GitHub to save. An owner can update, change listing status or delete. Public and unlisted links both open without signing in. Share can link directly to a saved file and line. | A second account edits a local copy, forks it and shares a new URL. Both projects show the permitted lineage. |
| Manage an account | My playgrounds filters and sorts its summaries in the browser and always shows the owned playground count and combined project-data and upload storage against the launch limits of 200 playgrounds and 50 MiB total per account. | A creator with spare slots sees the actual byte limit when a texture would take their account over budget. |
| Discover work | Homepage shows recent public projects, titles, stills and bylines. Submitting a search, selecting a tag or paging requests listed projects using simple SQL. My playgrounds filters locally while typing. | A new public playground appears once saved. An unlisted playground opens by link and never appears in discovery. |
| Return to an old demo | Redirect old `/#/edit/<slug>` links on both hostnames to the canonical `/p/<slug>` editor. Retain source, visibility, settings and dependency information. Any signed-in user can claim an active ownerless import from its Unclaimed byline. | Open a v1 bookmark, verify its new address and content, then claim it. Reopening the bookmark still reaches that project. |

## Architecture in brief

Cloudflare serves the cached application, runtime packs, preview shell, published gallery and saved project snapshots. Each share link maps directly to one current JSON object. The save request overwrites the object after a save or removes it after deletion, then purges that URL at Cloudflare. A failed publish gets a best-effort delete. The app has no scheduled maintenance job. Even a cold edge opens the playground without a project SQL query. The browser compiles projects and runs Pixi on the visitor’s GPU. Each playground stores its current source tree inline in one Postgres JSONB document. Saves replace the document, and forks copy it while reusing uploaded media. Revision history is deferred beyond launch. Neon Functions serve the API, managed Better Auth handles identity, and Neon Object Storage holds media. Published uploads use stable, unsigned Cloudflare URLs. A media cache miss goes straight to object storage. GitHub Actions builds, tests and promotes each release. Use one Neon project with two long-lived branches, staging and production. Deploy and test staging independently, then promote the tested artifact through a separate production release. Start on Neon Free. The [platform plan](neon-platform.md) connects each service to a request path, deployment step and usage meter.

## Starting point

The two local checkouts resolved to `fda63c9` during planning. The reference branch is named `release/v1.x`. The client already uses Preact, TypeScript, webpack and Monaco. The root redirects to the editor. V1 search renders a JSON result, and Clone creates another row. The server exposes create, read, update and search with Restify and Sequelize. MySQL provides persistence in the deployment described by the owner. The checked-in Travis matrix builds on Node 10/12, and the client test command prints a placeholder. Preserve the interactions people use while replacing the deployment and data model. [Routes](https://github.com/englercj/playground/blob/fda63c9a6c9441d8fe8f1b405b1f39814c769d38/client/src/pages/routes.tsx) · [Editor](https://github.com/englercj/playground/blob/fda63c9a6c9441d8fe8f1b405b1f39814c769d38/client/src/pages/Editor.tsx) · [API](https://github.com/englercj/playground/blob/fda63c9a6c9441d8fe8f1b405b1f39814c769d38/server/src/routes/playgrounds.ts) · [CI](https://github.com/englercj/playground/blob/fda63c9a6c9441d8fe8f1b405b1f39814c769d38/.travis.yml)

## Delivery order and exit criteria

1. **Prototype and verify provider usage.** Start from the [measured archive and traffic](production-sizing.md). On the staging branch prove a two-file Pixi playground, cross-origin texture upload, matching completions, cold open and successful Save. Compare actual Neon meters with the free-tier budgets.
2. **Ship a vertical slice to staging.** New → edit → sign in → save → anonymous reopen. Pass cross-account authorization, interrupted publication, sandbox isolation and local draft tests. Deliver independent preview startup and incremental builds, instrument both [phone timings](launch-scope.md#first-implementation-slice) for the USB Pixel check at final staging acceptance.
3. **Complete the community flows.** Ship forks, lineage, shared links, library, gallery/search and managed assets. Pass keyboard and narrow-screen reviews against the mockups. A missing still must never block saving.
4. **Rehearse the archive.** Time a full import and snapshot publication from a frozen dump, reconcile every row, exercise legacy links and claim races, and perform a timed rollback rehearsal. Collect exceptions with reasons and owner disposition.
5. **Cut over and retire the droplets.** Freeze v1 writes and import the final dump using the [cutover procedure](migration.md). Verify deployed production v2 and the final legacy DB backup, then switch DNS. Confirm traffic and legacy links on both public hosts before shutting down the old droplets.

Live hover, embeddable previews, stars and more first-party catalog packs are candidates after launch. Live collaboration and server-side execution would introduce persistent connections or paid compute into the authoring loop. Revisit them if authors identify a use the local editor cannot serve.
