# How Pixi Playground v2 works

**V2 architecture** · [Overview](README.md) · [Neon platform plan](neon-platform.md) · [Costs and alternatives](exploration.md) · [Import procedure](migration.md)

## Runtime topology

```mermaid
flowchart LR
    visitor["Visitor browser"]
    edge["Cloudflare static assets and Free Worker"]
    app["SPA and Monaco"]
    build["Build worker and IndexedDB"]
    frame["Sandboxed /preview.html iframe"]
    api["Neon Functions /v2"]
    auth["Managed Better Auth"]
    db[("Neon Postgres")]
    objects[("Neon Object Storage")]
    edge -->|fixed project or feed key on cache miss| objects
    api -->|purge canonical URL after publication| edge
    actions["GitHub Actions"]
    visitor --> edge
    edge --> app
    app <--> build
    app <-->|MessageChannel| frame
    app -->|API requests| edge
    edge -->|CRUD and search| api
    app <-->|GitHub sign-in| auth
    api -->|verify identity| auth
    api --> db
    api -->|publish snapshots and media| objects
    media["Cloudflare media cache"]
    frame -->|GET immutable URL| media
    media -->|cache miss, unsigned GET| objects
    actions -->|versioned shell and runtime packs| edge
    actions -->|deploy handlers| api
    actions -->|SQL migrations| db
```

Use a TypeScript workspace with four build targets. The web app uses Vite and Preact, with Monaco ESM and lazy-loaded language workers. The runner is a small independent build with no app or auth imports. The Node HTTP API uses parameterized SQL, versioned SQL migrations and a pooled driver with transaction support. A shared project-format package validates manifest versions, normalized paths, limits and API payloads at both ends. Pin a supported Node LTS, package manager, lockfile and exact production dependencies in the first implementation PR. Bundle the migration CLI separately from the API.

Deploy the app on the existing canonical domain, keep the alternate hostname and ship the trusted preview bootstrap as a second static document at `/preview.html` on the app hostname. Serve the SPA shell on direct `/p/:slug` and `/u/:creatorId` visits. Resolve legacy fragments before mounting the router using the [v1 redirect contract](migration.md#urls-and-playback). Use Cloudflare static delivery for files, an edge route for the published gallery and a same-origin proxy for the regional API. Deploy Neon Postgres, Functions and Object Storage together in N. Virginia. Verify cold-start latency and the upload path in staging. [Neon platform plan](neon-platform.md) · [Cloudflare static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Storage regions](https://neon.com/docs/storage/overview)

### Routing staging and production

Cloudflare serves one viewer-independent app shell and the trusted preview document. Serve static builds asset-first where possible. A thin Worker on the Free plan handles requests that need a Neon origin. Bind each allowed app or media hostname to one environment at deployment. For example, `staging.pixiplayground.com` selects the staging branch. Reject unknown hosts. Construct origin requests from the configured native Neon HTTPS endpoints so the upstream host and TLS name match. Each environment has its own credentials and cache keys.

| Request | Where it goes |
| --- | --- |
| Editor, Discover, creator or library navigation | Serve the cached SPA shell. The client resolves the route and loads the relevant data. Serve the real `/preview.html` file with its own CSP. |
| Exact-slug snapshot or default feed GET | Serve the public response from edge cache. On a miss the Worker reads its fixed key from the branch's private bucket using a read-only storage credential. Browser URLs stay stable. |
| Published media GET or HEAD | Serve the immutable public URL from the media cache. A miss fetches the object from the branch's public-read bucket. |
| Account data, mutations, submitted search or creator listing | Forward to the branch's Neon API over HTTPS. Bypass the shared cache. The API authorizes writes, publishes changed objects and purges affected public URLs. |

Use the [cache and release contract](#cache-release-and-operations) for freshness and the [staging handoff](implementation.md#bring-up-staging) for provisioning and acceptance.

## Project format and compilation

| Manifest member | Contract |
| --- | --- |
| `schemaVersion`, `mode`, `entry` | Start with version 1. New projects use `module` and `src/main.ts` or `.js`. Imported programs use `classic` and `demo.js`. |
| `files` | Map of relative POSIX paths to UTF-8 text. Allow JS, TS, CSS and JSON. Reject absolute paths, traversal, ambiguous case or Unicode-normalization collisions and duplicate normalized paths. |
| `directories` | Optional list of explicit relative directory paths, including empty folders. Infer ancestors from files and assets in older manifests. Validate paths in one namespace, reject a file used as a directory. Apply a folder removal atomically to draft paths, asset references and open tabs. Validate a surviving entry file before accepting the edit. |
| `runtime`, `packages` | One exact modern Pixi version for new projects at launch, runtime-pack ID and immutable digest. Dependencies are tagged as catalog, npm, external ES module or classic script. Catalog entries lock immutable artifacts and declarations. npm entries record exact version and the resolved browser ESM URL. URL entries record their URL, module import name or classic order, and optional integrity. Existing manifests containing catalog pins or classic script URLs map into these variants without changing execution order. |
| `assets` | Logical name → immutable published asset ID with canonical media URL, MIME and digest, or an external HTTPS URL. Keep remote references visibly distinct. Classic projects also retain an ordered list of script URLs and original runtime selector. |
| `settings` | Live-update preference, canvas dimensions/background and renderer preference. Store per-device pane widths, active file and font size locally. |

**Example.** In Orbit loom, `src/main.ts` imports `./orbit`, `./theme.css` and `pixi.js`. The build worker resolves the helper in memory, collects CSS, and uses the catalog entry for Pixi. For a published texture the playground can pass the full media URL directly to Pixi, `fetch` or an image element. The manifest retains its logical project path for editing. [Asset reference contract](editor-interactions.md#uploads) A renamed file produces a diagnostic at each stale import. Keep the local text editable when the build fails.

Use esbuild-wasm in a dedicated worker with a virtual filesystem resolver and source maps. The self-hosted catalog ships exactly one modern Pixi runtime preset at launch. Legacy playgrounds use their migration loader. Future entries follow the [catalog contribution guide](catalog.md). CI builds each pack from a lockfile, tests a render, records licenses and publishes the declarations, JS and digests together. Exclude package install hooks and Node-only entry points from the browser contract. Lazy-load packs on selection, verify their digest and cache by digest. Retain published packs while saved projects reference them. Additional npm packages and module URLs use the browser ESM resolver without a server install. Ordered external classic scripts can precede a module entry or the historical classic source. Keep remote imports and permission state within the isolated runner. See the [dependency contract and catalog maintenance](editor-interactions.md#runtime-and-packages). [esbuild browser API](https://esbuild.github.io/api/#browser) · [Pixi v8 migration guide](https://pixijs.com/8.x/guides/migrations/v8)

Create one Monaco model per file with stable `file:///project/…` URIs. Give the TS/JS worker the same paths, compiler options, dependency declarations and module-resolution rules used by the build. Preserve undo/cursor state across tabs. Dispose old models and extra libraries on project/version changes. Acceptance includes cross-file completion, go-to-definition, a version-specific API mismatch and no duplicate Pixi declarations when switching between a modern project and an imported classic project. Measure editor, language-service and render startup separately. Provide a plain-text editing fallback on narrow/touch devices where Monaco is unsupported. [Monaco documentation and mobile support](https://github.com/microsoft/monaco-editor)

See the [editor implementation guide](editor-interactions.md) for the Files tools, resource resolution, title updates, console state and acceptance tests for the visible controls.

### Preview startup and incremental builds

Split the editor route from Discover and creator pages. List pages load their UI, summaries and stills. Load Monaco, language workers, compiler WASM and Pixi only on routes that need them. On a shared editor route, fetch the snapshot and start preparing the build worker in parallel. As soon as the manifest identifies the runtime and entry, start the appropriate runner and build path. Monaco initializes independently on desktop. On phones load it when Code opens, including from a valid source link. Preview startup proceeds independently of the editor and type service.

Keep one worker and one esbuild context for the open modern module project. Update the virtual filesystem before each rebuild so imports see edited, added, renamed or deleted files. Serialize builds and coalesce pending edits to the newest generation. Drop stale completions. Recreate the context when the entry, resolver settings or dependency lock change. Dispose it and the worker when leaving the project. Each successful run still gets a fresh sandbox frame. Exercise a changed helper, a rename that breaks an import and a subsequent fix. Measure startup and edit latency in the [first implementation slice](launch-scope.md#first-implementation-slice).

A source link adds a client-only fragment to `/p/:slug`. Every location uses the same snapshot GET and cache key. The editor resolves the fragment after loading the source tree. Legacy hash routing remains scoped to its existing root routes. [File-and-line link contract](editor-interactions.md#file-and-line-links)

### Edit → run

```mermaid
sequenceDiagram
    actor Author
    participant UI as Editor
    participant W as Build worker
    participant R as New sandbox frame
    Author->>UI: Edit file
    UI->>UI: Persist local draft and increment generation
    UI->>W: Debounced build for generation N
    W-->>UI: Diagnostics or bundle, CSS, source map
    UI->>UI: Drop stale completions
    UI->>R: Load bootstrap and establish channel
    UI->>R: Transfer bundle and published URL references
    R-->>UI: Ready, console and runtime errors tagged N
    Author->>UI: Stop
    UI->>R: Destroy frame and release resources
```

Target a 300 ms debounce for a small project. On compile error, label the canvas “Last successful run” and keep it visible. Tag every asynchronous update with the draft generation. On successful build, replace the frame, release prior object URLs, map diagnostics to files and cap forwarded logs. Start the isolated preview automatically on opening either a new starter or a shared link. A saved still covers startup. Refresh discards the current runner and rebuilds the latest draft, even if Live updates on edit are paused. Fullscreen targets the preview container. Destroy the runner on leaving the project. Gallery cards display stills.

### Preview FPS and console transport

Install instrumentation in the runner bootstrap before the user entry executes. For each supported Pixi pack, provide a tested adapter observing completed top-level render calls for the primary visible canvas. Install the adapter when the pinned pack loads so it observes an ordinary user-created Application and a manually rendered stage without edits to user code. Count only render-to-screen operations for the primary canvas; exclude render-to-texture passes. Count at most one render per display-frame interval so multiple draws in one refresh do not inflate FPS. Compute frames divided by elapsed visible time over a rolling second. Send at most four updates per second over the existing run-scoped MessagePort, with a bounded ten-second history in the editor. The label refers to the rate at which Pixi submits frames for that canvas. Unsupported custom builds may show a separately labeled **Browser Hz** estimate from animation callbacks, or “Unavailable”. A generic animation callback alone cannot establish that Pixi rendered a frame. [Pixi ticker](https://pixijs.com/8.x/guides/components/ticker) · [Browser animation timing](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)

Reset samples on rerun. Show warming up before the first valid measurement, 0 FPS for an observed renderer that stops drawing while visible, and Paused on Stop or backgrounding. Resume with a fresh window. A stalled heartbeat marks the last value stale. Test a display-paced animation, a manually throttled 15 FPS scene on a faster display, an idle canvas, multiple draws per refresh, background/resume, an old run still sending data and a custom runtime without an adapter.

The build worker sends diagnostics directly to the shell. The runner forwards console.log/info/debug/warn/error, uncaught errors, unhandled promise rejections and resource-load failures. Preserve native console behavior and register handlers before loading dependencies. Use an envelope with run ID, sequence, elapsed time, severity, source, bounded arguments and optional stack/location. Source-map worker and runtime locations back to project files. Render text and object previews as inert text; limit strings, argument count and nesting, handle cycles, and avoid invoking getters. Batch bursts, drop excess messages with an explicit count, validate sizes again in the shell and discard late packets from a replaced frame. Keep up to 500 rows per open editor in memory. Exclude code, log text, FPS samples and stacks from telemetry and cloud storage.

Test a nested object with a cycle, duplicate messages, a rejected promise, an external texture error, a compile error and a log flood. Verify keyboard access to a mapped source line, correct attribution to the current run and responsive Stop and Clear actions. See the [expanded console and toolbar](design.md#preview-performance-and-console).

### Isolation and media

Treat saved JS, custom runtimes, dependencies and media as untrusted. The app CSP allows its own static preview document and build workers. The parent loads `/preview.html` in a scripts-only sandbox. Its effective origin is opaque even though the HTML is delivered from the app host. Serve only trusted immutable bootstrap code at this path and keep it inert on direct visits. The runner has its own CSP and an iframe sandbox granting scripts only. Omit same-origin, navigation, popups, forms and downloads permissions. The runner never receives session tokens, presigned writes, database access or privileged app commands. The bootstrap accepts a handshake only from the expected parent origin and window. Address the opaque child through its specific window, transfer a fresh MessagePort and nonce, then validate message type, run ID and bounds. An opaque child has origin `null`, which cannot identify it. [Iframe sandbox semantics](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe)

Modern packs and uploaded bytes can run from bounded blobs. Restrict runner connections, scripts and media to the resources required by its mode. External HTTPS resources are opt-in on shared runs, requested credentiallessly by the browser under a per-run origin policy. Historic classic scripts needing broader compatibility use the same sandboxed frame, visible dependency list and per-origin permission for external resources. Never turn arbitrary URLs into an API-side fetch proxy. Resource errors identify the file, URL or network permission. Canvas capture can fail with cross-origin textures. A timeout, unsupported GPU, blocked script or missing asset leaves the source, console, Stop and still available. Browsers cannot guarantee preemption of hostile synchronous code in a frame. Exercise automatic startup, Refresh recovery, Stop and navigation across the target browsers.

Only an authenticated owner can upload to a saved project. Accept one opaque file per request. Allow final extensions `.png`, `.jpg`, `.jpeg`, `.webp` and `.json`, case-insensitively, and enforce the 5 MiB limit on actual bytes received. Publish the original bytes with a content type assigned from the extension and `nosniff`. Authors upload each file independently and provide any references their code or data needs. Check account capacity as part of attaching it. [Media delivery](neon-platform.md#published-media-reads)

Only an explicit authenticated owner save or thumbnail update can submit a candidate still for the current saved document. Public views and guest runs use an existing still or a local placeholder. For an owner-submitted still, decode it, enforce dimensions and re-encode to a fixed 640×360 image in a bounded trusted media path. Attach only if the candidate still corresponds to the current saved content. Use a deterministic placeholder on timeout, imported projects or tainted canvases. A gallery read never runs a thumbnail-rendering job.

## Persistence and relationships

**Settled for launch.** Each playground row holds one current `document JSONB`. Its `files` map stores each normalized project path and the complete editable text, alongside the entry point, explicit directories, settings and dependency pins. A save replaces the current document. A fork copies it into a new row, records the parent playground ID and reuses the referenced uploads. Title, owner, slug, visibility and timestamps stay relational. Attachments link the playground to immutable media in object storage. The published CDN snapshot is a disposable view of the current playground. Revision history is deferred. [Example document and future history](launch-scope.md#what-goes-into-the-jsonb-document)

```mermaid
erDiagram
    ACCOUNT o|--o{ PLAYGROUND : owns
    PLAYGROUND o|--o{ PLAYGROUND : parent_of
    PLAYGROUND ||--o{ PLAYGROUND_TAG : has
    TAG ||--o{ PLAYGROUND_TAG : labels
    PLAYGROUND ||--o{ PLAYGROUND_ASSET : uses
    ASSET ||--o{ PLAYGROUND_ASSET : referenced_by
    ASSET o|--o{ PLAYGROUND : provides_still
    PLAYGROUND ||--o| LEGACY_IMPORT : imported_from
    ACCOUNT {
      uuid id PK
      text auth_subject UK
      text display_name
    }
    PLAYGROUND {
      uuid id PK
      text slug UK
      uuid owner_id FK
      bigint db_bytes
      bigint upload_bytes
      jsonb document
      text title
      uuid still_asset_id FK
      uuid parent_playground_id FK
      text visibility
      timestamp created_at
      timestamp updated_at
      timestamp deleted_at
    }
    ASSET {
      uuid id PK
      text object_key UK
      text digest
      bigint size_bytes
      text mime
    }
    PLAYGROUND_ASSET {
      uuid playground_id FK
      uuid asset_id FK
      text path
    }
    TAG {
      uuid id PK
      text name
    }
    PLAYGROUND_TAG {
      uuid playground_id FK
      uuid tag_id FK
    }
    LEGACY_IMPORT {
      bigint mysql_id PK
      uuid playground_id FK
      text source_digest
    }
```

The ownership edge applies only to owned rows. `owner_id` is nullable for imports and administrative tombstones. Also store title, description, moderation state and timestamps. Enforce unique case-sensitive slugs, tag joins and attachment paths per project. Validate the document and attachment references in the write transaction. Derive ownership and ancestry on the server. Index public active rows by `(updated_at DESC, id DESC)`, owned active rows by owner and time, and children by parent playground. Search active listed projects with parameterized SQL. Match the literal search text case-insensitively against title, description, creator display name or tag name (escape SQL pattern wildcards). Apply any selected tag as an additional exact filter. Use EXISTS for tag matches so a project appears once. Creator pages add an exact owner-ID filter. Use the same visibility predicates for rows and counts, then order by updated time and ID descending and apply the bounded cursor. Public summaries expose the current owner’s application account UUID and display name for the byline, or null for an unclaimed import. Use that UUID for `/u/:creatorId` so duplicate or changed display names resolve correctly.

### Account limits

The settled launch limits are **200 active owned playgrounds** and **50 MiB combined logical storage per account**. One MiB is 1,048,576 bytes. Enforce 64 text files and 512 KiB total UTF-8 source per new project, 5 MiB per uploaded file and 60 saves per hour per account. Apply the hourly limit to cloud saves, leaving local edits and preview runs unmetered. Use configurable server limits. My playgrounds and the upload picker read the same account snapshot.

| Counter | Accounting rule |
| --- | --- |
| Owned playgrounds | A first save, fork or successful claim takes one slot. Later saves reuse the slot. Deleting the project releases it. Ownerless archive rows belong to the service until claimed. |
| Project data in Postgres | Count each distinct UTF-8 source body once per current project. Compute digests while validating the inline files. Add path names, the serialized non-source manifest fields and current title, description and tags. Exclude file contents from the metadata subtotal so they are counted once. |
| Uploads | Charge each distinct uploaded digest once per current project. A fork pays for its own references. External URLs contribute their stored reference. Service thumbnails are outside the account quota. |

Store the current logical DB and upload byte subtotals on each project. In the write transaction, lock the account row, count its active owned projects and sum both subtotals. Check the projected count and bytes, then update the affected project. Deletion releases capacity immediately. The private library response returns the full-account totals from the same consistent read as its summaries. Browser filters never change those meters. A failed quota check rolls back the write.

Overwriting the JSONB document releases superseded source text from the project’s logical usage. Remove dropped attachment references during the edit or delete. After commit best-effort delete physical media whose final reference was removed, then purge its immutable URL. Allocate a fresh opaque key if those bytes are uploaded again after release. A fork owns an independent current tree and points to the parent project. Keep a minimal parent tombstone so its slug stays reserved and its forks show “Source unavailable.” Check the count and storage limits independently, a claim race, and deleting a parent whose fork still uses an asset.

## Guest drafts and the first cloud save

Visitors can open a public or unlisted link, start from a template, edit source files and folders, change runtime dependencies, preview and inspect FPS and Console. Keep a best-effort local draft of text and settings in IndexedDB. Reading published attachments from a shared project and using external URLs works without an account. Files → Uploads prompts for GitHub sign-in before opening a picker. There is no guest binary attachment, device asset library or upload queue.

Require a verified account for every cloud mutation. Return 401 for missing identity and check ownership before accepting upload bytes. New projects require an explicit Save first. A nonowner must Fork before uploading. Cloud writes require connectivity and user intent. [Upload interaction](editor-interactions.md#uploads)

Test a guest creating two source files, editing and running the playground with the network disabled after the starter and runtime have loaded. Open a shared project signed out and verify the published textures render. Click Uploads, cancel, and check there was no file chooser, binary persistence or mutating request. Compare database and object counts before and after anonymous calls to protected endpoints.

## API contract

All paths below are relative to `/api/v2`. Read responses separate viewer-specific capabilities from public gallery data. Write requests carry the current session access token. Validate signature, allowed algorithm, issuer, token lifetime and configured audience where issued against the environment’s auth keys. Resolve the account from the verified subject. Use OAuth state/PKCE through the supported SDK, explicit callback origins and a same-origin return path. Scope auth cookies to the auth host, keep access tokens in memory and protect cookie-authenticated endpoints with origin/CSRF checks. [Neon authentication flow](https://neon.com/docs/auth/authentication-flow)

| Endpoint | Access and result |
| --- | --- |
| GET /playgrounds?cursor=&q=&tag= | Public active summaries, stable time/ID cursor, bounded page size. Never return manifests here. |
| GET /creators/{creatorId}/playgrounds?cursor= | Public creator name, public-only total and a cursor page of public active summaries for this owner ordered by updated time and ID. Apply all visibility filters before counting or paging. A known creator with zero results returns an empty page. An unknown ID returns 404. |
| GET /me/playgrounds | Authenticated, private, no-store. Return all owned summaries (maximum 200) and full-account usage and limits. Include title, slug, visibility, last save, ID and a still URL where available. Project bodies load on open. The browser handles title filtering and sorting. |
| GET /me/playgrounds/{slug} | Owner-only editor read from the database when opening through My playgrounds. Private, no-store. |
| GET /playgrounds/{slug} | Public or unlisted by exact slug. Credentialless current snapshot with source tree, manifest, metadata and public byline. Both viewer types use the same response. Missing/deleted → 404. [Published project reads](neon-platform.md#published-project-reads) |
| GET /playgrounds/{slug}/lineage | Fetch only when details opens. Filter related projects by permitted visibility. Keep unlisted relatives out of public enumeration. |
| POST /playgrounds | Signed-in create. Use the draft visibility (default Public when omitted) and draft title (default Untitled playground). Validate the snapshot and assets. Return 201, canonical slug and current snapshot ETag. |
| PUT or DELETE /playgrounds/{slug} | Owner only. PUT replaces the current content. DELETE releases quota and removes the published snapshot inline. |
| PATCH /playgrounds/{slug}/title | Owner only. Update the current title, check quota and publish without submitting dirty editor files. [Inline title edit](editor-interactions.md#owner-title) |
| PATCH /playgrounds/{slug}/visibility | Owner only. Apply Public or Unlisted to saved settings, refresh Discover and keep the share URL. Before creation, store this choice on the local draft instead. |
| POST /playgrounds/{slug}/forks | Signed-in user supplies the working copy. Validate source access, file tree and permitted attachments, copy the document and link the parent project. |
| POST /playgrounds/{slug}/claim | Any signed-in account may claim an active ownerless import. Set the owner atomically and refresh any published public summary. |
| POST /playgrounds/{slug}/attachments | Owner-only bounded transfer. Validate, charge and attach in this request. Confirmed removal uses DELETE /playgrounds/{slug}/attachments/{id}. |
| Media host GET or HEAD /v1/{opaque-id}.{ext} | Separate public CDN route outside `/api/v2`. Return the verified immutable representation from edge cache or the fixed object-storage origin. Project responses include the canonical HTTPS URL. |

Identity errors return 401, denied ownership 403, taken claim or duplicate path 409, invalid project 422, large payload 413, rate/quota limit 429 with a reason and retry/reset guidance. Display the local draft on every error. Default forks of unlisted projects to unlisted. Public lineage omits unlisted ancestors or children, even their slug and count. A child of a removed origin displays “Source unavailable.”

### Sign in → save → share

```mermaid
sequenceDiagram
    actor Author
    participant UI as Web app
    participant Auth as Better Auth
    participant API as Function
    participant DB as Postgres
    Author->>UI: Save local draft
    UI->>UI: Keep a local draft for the OAuth return
    UI->>Auth: Start sign-in
    Auth-->>UI: Return to draft with session
    UI->>UI: Resume requested Save using draft title and visibility
    UI->>API: POST current project with token
    API->>DB: Check quota and write current project
    DB-->>API: Commit
    API->>API: Write fixed JSON and purge URL
    alt Published
        API-->>UI: Saved and shareable with canonical slug
    else Publication interrupted
        API->>API: Best-effort delete snapshot and purge
        API-->>UI: Project saved in library, sharing unavailable
    end
```

In **Project details → Visibility**, a new draft can switch to Unlisted locally before any cloud write. On a saved playground, the owner can change visibility there and apply it to the saved metadata without saving dirty source. Setting visibility updates discovery and keeps the direct link valid. Save uses the selected value without an intervening dialog. Disable Save while the tab has a save in flight. Show a connection error if the server did not confirm the outcome. The author may keep editing in the open tab, check My playgrounds or explicitly Save again. Reload or disconnection may lose unsaved edits. Only explicit actions send writes.

### Fork and claim

```mermaid
sequenceDiagram
    actor User
    participant API
    participant DB
    User->>API: Fork working copy with session
    API->>DB: Verify source access and quota, copy working tree, record parent
    DB-->>API: Commit independent slug
    API-->>User: Child playground and canonical URL; enable Share after publication
    Note over User: Activate Unclaimed, then confirm Claim playground
    User->>API: Claim unowned import with session
    API->>DB: Lock and check import eligibility, owner IS NULL and active
    alt One row acquired
        API->>DB: Check account capacity and assign owner in one transaction
        API-->>User: Same URL, owner controls
    else Already claimed or withdrawn
        API-->>User: Refresh owner and offer fork
    end
```

## Cache, release and operations

Refresh the first Discover page during gallery-changing requests. Its fixed object serves cold and warm reads independently of SQL. [Request and failure behavior](neon-platform.md#publish-the-gallery-after-a-save)

Cache content-hashed static assets for a year with immutable semantics, but revalidate HTML and the legacy-link bridge. The default Discover page uses the published feed. Typing public search text stays local until Enter or Search commits it. Tag selection and paging use the submitted query immediately. Search, tag filters, creator lists and later public pages run uncached SQL at launch and return `Cache-Control: no-store`. A fresh request sees committed visibility changes. Test a creator with public and unlisted projects as a signed-out visitor, including counts and later pages. Use the published exact-slug snapshot for shared opens, including unlisted links. Bypass shared caches for account data, viewer capabilities, mutations, errors and on-demand lineage. Published media is independently cacheable even when referenced by unlisted projects. After a gallery-visible change, republish the default feed and purge its fixed URL. On delete, remove the fixed object and purge the exact data URL. On delete or unlist, exclude the project from all subsequent public list queries. Keep an edge denylist or bypass public caching when an urgent takedown must precede purge propagation.

Build locally with one workspace install, a local PostgreSQL instance, test auth issuer, S3-compatible store and the same-deployment sandboxed preview. CI integration tests use real PostgreSQL constraints. Hosted staging additionally exercises real OAuth, Neon Functions, bounded uploads and storage CORS and Cloudflare routing. Use synthetic fixtures in the shared staging branch of the single Neon project. PR checks run against local test dependencies. [Neon branch authentication](https://neon.com/docs/auth/overview) · [Neon Object Storage](https://neon.com/docs/storage/overview)

| GitHub Actions event | Jobs and evidence | Promotion condition |
| --- | --- | --- |
| Pull request | Frozen install, lint, typecheck, unit tests, SQL migrations from empty and previous schema, API integration tests, browser tests, build web/runner/API/packs. Exercise two accounts, interrupted saves and concurrent claims, old URL and mobile fallback. | Required checks pass. Fork PRs receive no deployment secrets. |
| Main or release candidate | Build once for the commit, publish content hashes and a manifest for each component, run deploy and smoke tests in staging. Record release SHA, migration version, pack digests and test evidence. | Use an environment-specific config file outside the hashed bundles. Promote identical artifacts. |
| Version tag and protected production environment | Serialize releases. Apply additive SQL, publish runner/packs and compatible API, then switch shell. Smoke anonymous open, signed save/fork/delete on a disposable record and v1 link. | Retain the prior artifact manifest. Defer destructive schema cleanup until the rollback window ends. |

Pin third-party actions by commit. Use OIDC where supported and short-lived, environment-scoped credentials otherwise. Keep secrets out of PR builds and artifacts. Record deployment IDs and make migrations retry-safe under an advisory lock. Roll back a bad shell/API to the prior compatible versions, preserve newer user writes and use a forward data repair for a schema defect. [GitHub Actions OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect)

Log operation, request ID, latency, status, bytes and release ID. Exclude tokens, source, signed URLs and unlisted slugs. Use provider alerts for errors, quota saturation and usage. Keep health checks static so idle time creates no database traffic. Retain the frozen migration backup for cutover.
