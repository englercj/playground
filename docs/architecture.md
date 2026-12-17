# How Pixi Playground works

## Edit and run

The [editor](../web/src/editor.tsx) opens the [two-file starter](../shared/src/starter.ts) at `/new` or a published document at `/p/<slug>`. A [local draft](../web/src/drafts.ts) can survive navigation and GitHub sign-in. Saving publishes a playground. Editing a local draft alone never updates the shared URL. **Playground actions → Discard local changes** validates the latest saved document before removing that playground’s local draft. On `/new` it restores the selected starter.

The [compiler worker](../web/src/compiler.worker.ts) bundles module code from the document's virtual files. The [preview controller](../web/src/preview.ts) starts a fresh scripts-only iframe for each run. The [runner](../runner/src/bootstrap.ts) loads the selected [PixiJS runtime](runtime.md), runs external scripts in order and starts the entry file. Imported v1 documents use classic script mode.

Keep the preview isolated. The sandbox has an opaque origin. The parent and frame communicate through a dedicated message port for the current run. Keep account tokens and privileged operations in the app. Opening a playground can load external HTTPS resources and connect to secure WebSocket servers automatically. Audio and video can use HTTPS, blob URLs and inline data URLs. Browser cross-origin rules still apply. The [operator thumbnail tool](operations/thumbnails.md) limits network access to public HTTPS reads.

## Read and publish

The [Worker](../edge/worker.mjs) serves the web app and routes requests by host, path, method and query.

| Request | Data source |
| --- | --- |
| Shared playground by exact slug | Published JSON snapshot |
| First unfiltered Discover page | Published feed |
| Uploaded media | Object storage on the media host |
| Search, pagination, creator listings, lineage and owner reads | [API](../api/src/handler.ts) and PostgreSQL |
| Authenticated changes | [Mutations](../api/src/mutations.ts) and PostgreSQL, followed by [publication](../api/src/publication.ts) |

On a cold read of a shared snapshot, the Worker reads object storage directly. A repeat request can hit the edge cache. A save must replace the published snapshot and invalidate stale cache entries. A committed database change can outlive a failed publication. Check the mutation's publication flags and the signed-out URL before assuming a change is visible.

An unlisted playground is accessible by URL and excluded from public listings. Forking creates a separate playground. Claims assign an unowned import to one account at its existing URL. See [legacy compatibility](../migration/compatibility.md).

## Storage and limits

[Account limits](../api/src/accounting.ts) apply to logical bytes. Each playground counts its project data and uploaded bytes, with repeated file contents and repeated uploads deduplicated within that playground. Referencing an upload from a fork can keep the physical object alive after the original is deleted. [My Playgrounds](../api/src/queries.ts) returns per-playground sizes only for the owner.

Use [local tests](../README.md#check-a-change) for isolated API and browser checks. Use [attended staging acceptance](../api/acceptance/README.md) for real sign-in, ownership and provider observations.
