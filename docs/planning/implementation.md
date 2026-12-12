# Implementing Pixi Playground v2

Use this guide to build v2 from the consolidated planning baseline on local `main` and deliver a staging-tested release candidate for the owner's cutover. The first deliverable is a working two-file playground that a guest can edit, an owner can save, and another browser can reopen through the CDN. Build outward from that path. The [launch scope](launch-scope.md) records settled decisions, the [architecture](architecture.md) defines data and API contracts, and the [design](design.md) and [editor interactions](editor-interactions.md) define what the user sees.

## Start in the right checkout

Run these read-only commands from the repository root.

```powershell
git status --short --branch
git worktree list
rg --files docs/planning
```

Start in `C:\Users\engle\source\repos\playground` on the current local `main`. The consolidated planning commit is `aeac2f7`. Build v2 from scratch using the plans, mockups and bunny master. Work and commit directly on `main` by default. Use the existing `release/v1.x` checkout at `fda63c9` for legacy route, data and playback comparisons.

Use temporary branches or worktrees when useful for parallel work. The agent that creates one owns integration and cleanup. Merge its changes into `main`, run the relevant checks on the integrated commit, remove the temporary worktree and delete its merged branch. A milestone is complete when its implementation and fixes are on `main`, its acceptance checks have passed and its temporary checkouts and branches are gone. Identify and deploy the staging candidate by its integrated `main` commit.

Use synthetic fixtures for development and CI. Store real dumps, credentials and raw user source outside commits, CI artifacts and shared staging.

## 1. Establish the build and prove the provider path

Find staging infrastructure credentials in the [operator credential guide](../operations/operator-secrets.md). Use the [local rehearsal SQL file and checksum](migration.md#local-rehearsal-input) directly.

- Pin the toolchain and dependencies in the repository. Set up the four TypeScript targets from the architecture guide: shared project format, Vite/Preact web app, isolated runner and Node API. Build the migration CLI separately. Implement a two-file starter and synthetic fixtures for public, unlisted and ownerless playgrounds. Provide local commands for install, development, build, typecheck, migrations and tests. Document the actual commands and required environment variable names in the developer README.
- Put lint/type checks, unit tests, disposable Postgres integration tests, browser smoke tests and production builds in GitHub Actions. Keep the staging deploy separate from PR checks. Produce a release manifest containing the commit, migration version and artifact digests so the production job can promote the tested build.
- Verify the intended Neon Free services in the target project and region early. On the shared staging branch, exercise the real GitHub callback, a transactional write with the restricted DB role, a private snapshot read through Cloudflare, and a credentialless read of a published texture. Check branch IDs, origins, CORS and measured usage. Record any unavailable capability and its impact before substituting a provider or enabling paid resources. Local adapters can keep implementation moving while staging access is pending. [Provisioning and release](neon-platform.md)

**Exit evidence.** From a clean checkout, one documented command sequence builds all targets, applies migrations to empty local Postgres and runs the synthetic tests. Identify which provider checks passed on staging and which still need access. Complete the hosting checks against the slice below as its routes become available.

### Bring up staging

Use the [routing contract](architecture.md#routing-staging-and-production) for the Free Worker, native Neon origins and static preview.

**Readiness checked December 10, 2026.** The two runtime database profiles are cached locally. The staging branch has no configured Auth, buckets or deployed Functions. The Cloudflare zone is active with no staging DNS record, Worker custom domain or zone Worker route. GitHub reports repository admin access and no deployment environments. Recheck each service before creating it.

**Owner participation.** The agent can start provisioning on staging. If a provider requires an account holder to register the GitHub OAuth app, issue a scoped CI token or unlock 1Password, request that specific action with the callback or permission details. At browser acceptance, arrange one attended GitHub sign-in with an existing account. At final device acceptance, ask the owner to connect the Pixel 10 Pro XL by USB. The synthetic ownership fixture and local migration rehearsal are agent tasks.

1. **Database.** Target project `cold-union-61997334`, staging branch `br-silent-shadow-bdllvhiu`. Obtain a direct, staging-only credential for the migration owner and store it in `Neon Staging/migration_database_url`. Sync `migration-staging` with the operator script, then run the migration CLI built in this milestone through `-Action Run -Profile migration-staging`. Document the tested command. If this owner differs from `neondb_owner`, apply current and future table and sequence grants for `pixi_app_staging`. Verify an API write with the pooled `database-staging` profile. [Credential profiles](../operations/operator-secrets.md)
2. **Origins and GitHub OAuth.** Use `https://staging.pixiplayground.com` as the app origin. Serve the static preview document there too. Scope the auth callback and cookies to the app. The iframe receives only code, public asset references and its per-run channel. Enable Auth on the staging Neon branch. Register a GitHub OAuth app using the callback URL shown by that branch, enter its client ID and client secret in Neon's GitHub provider settings, and add the staging app origin to trusted redirects. The client secret belongs to the OAuth application. A person signs in on GitHub's own page and completes any MFA. Obtain the issuer, JWKS URL and allowed signing algorithm from the actual staging issuer, plus the audience if issued. Verify a GitHub round trip returns to the staging app. [GitHub OAuth app setup](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
3. **Storage and API.** Create the private snapshot/feed bucket and public-read media bucket on staging. Give the publisher scoped write/delete credentials. Bind the private-bucket read-only credential to the staging Worker. Public object GETs need no storage credential. Build and deploy the Neon Function to the verified staging branch. Configure the API and edge bindings for the storage endpoint and region, bucket names, credentials, auth settings, runtime DB URL, origins, zone ID and purge token. Map the operator profiles to the names consumed by each service. Verify a cold snapshot and public texture through the CDN, then save and verify purge and replacement.
4. **Cloudflare delivery.** Deploy the editor and `/preview.html` together, with distinct CSPs and a scripts-only iframe sandbox. Bind the staging app and media hostnames in the existing zone and configure their branch and origin map. Set cache eligibility and exact-URL purge. Measure Worker invocations on cache hits and misses. Verify TLS hostname routing, a cache miss then a hit, correct HTML/JS MIME types, reload of a deep link, and save/delete invalidation. Test signed-in frame isolation, public asset CORS and legacy playback. Keep live v1 hostnames pointed at v1.
5. **Hosted releases.** Add the PR build/test workflow and a distinct staging deploy job using the GitHub `staging` environment. Put nonsecret origins, IDs and bucket names in environment variables, with scoped Neon and Cloudflare deployment credentials in environment secrets. Supply the API's zone-scoped purge token separately from its deploy credential. Keep runtime secrets in the consuming service's secret bindings. The Codex plugin and local DPAPI cache support interactive operator work. A hosted Actions runner needs its own credentials. Deploy one identifiable staging build, exercise the real endpoints, and record the workflow run and artifact digests. Keep production promotion separate. [Cloudflare CI authentication](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
6. **Rehearsal and device.** Use the verified [plain SQL file and checksum](migration.md#local-rehearsal-input) for the full local migration rehearsal. Build the phone timing hooks with the first slice. Run physical measurements at final staging acceptance when the owner plugs in the Pixel.

### Verify ownership and GitHub sign-in

Use two synthetic users with the local test issuer for deterministic two-user API and CI checks, including simultaneous claims. Keep that issuer confined to local tests. On staging, use one attended real GitHub sign-in plus a synthetic playground already owned by a different application user. Seed that second owner and disposable playground through staging fixture tooling and publish its snapshot. As the signed-in tester, verify an own-project save, a denied update/delete/upload on the other owner's project, a successful fork to the signed-in account and an unchanged parent. Reopen in a signed-out browser. This exercises a real OAuth round trip and real cross-owner authorization. A separate human can optionally sign in with their existing GitHub account in their own browser for a two-person walkthrough. Record which path ran. The owner need not create test GitHub accounts, supply passwords, or export sessions.

## 2. Deliver the first implementation slice

| Build in this order | Check through the product |
| --- | --- |
| Guest editor and isolated preview | Open a two-file starter, change an imported helper and see the result. Preview starts automatically. Keep source and settings locally. Opening Uploads prompts for GitHub sign-in before picking a file. Check zero guest-created database rows or stored objects. Verify runner isolation, origin permissions and message validation using the architecture fixtures. |
| Owner save and publication | Carry the draft through GitHub sign-in and explicit Save. Store the full source tree inline in one JSONB document. Default to Public and respect Unlisted selected before saving. Publish one fixed snapshot and purge its URL. A fresh signed-out browser opens it on a cold edge with zero project SQL queries or Neon Function calls. Verify owner-only writes, inline title editing with dirty source, delete and the documented interrupted-publish behavior. |
| Upload, fork, claim and compatibility checks | Attach a texture to a saved owner's project, copy its stable URL and render it signed out. Fork, edit one copy and delete the parent. The fork retains its independent source and texture. Exercise slot and byte limits, rate limiting, the first-come claim on an ownerless fixture and exact-case v1 redirects. Verify claims originate from the Unclaimed byline. |
| Preview startup and repeat edits | Start snapshot loading and compiler preparation in parallel. Start the preview independently of Monaco. On phones load the editor when Code opens. Reuse one esbuild context for the modern project and start a fresh sandbox frame on each successful build. An invalid edit preserves the last good canvas. A later valid edit wins over a stale completion. A fresh Discover or creator route loads zero Monaco, compiler or Pixi resources. |

**Exit evidence.** Run the staged ownership and sign-in checks above, implement the timing hooks, and exercise them on desktop and a phone-sized viewport. At final staging acceptance, ask the owner to connect their Pixel 10 Pro XL via USB and approve debugging. Check `adb devices -l`, open the candidate in Chrome on the phone, then attach through `chrome://inspect/#devices`. Record three cold opens, three warm opens and three edits with the debounce included, using the linked procedure. Report individual timings, medians and actual device/browser/network. Keep implementing while the phone is disconnected. [Phone measurement procedure](launch-scope.md#first-implementation-slice) · [Chrome USB debugging](https://developer.chrome.com/docs/devtools/remote-debugging/)

## 3. Complete the editor on desktop and phone

- Implement the Files, Code and Preview layouts against the mockups. Cover file/folder creation, inline rename, confirmed deletion, entry selection, tabs, keyboard focus and the touch editing fallback. Use the bunny master and Lucide controls. Wire Refresh, Fullscreen, Live, the rendered FPS graph and the bounded console with source-linked errors. Check that switching phone tabs preserves the running playground and editing state.
- Start with a pinned modern Pixi version. Resolve selected versions and their declarations through jsDelivr. Implement exact-version npm, external ES modules and ordered classic scripts. Preserve the legacy loader. Test package failure, cancellation and reopening a saved pin. Test historical lock compatibility. [Runtime compatibility checks](catalog.md)
- Implement canonical Share and **Copy link to file and line**. Open a nested saved path at its one-based line on desktop and in Code on mobile. Both links fetch the same snapshot. Verify fallback for renamed or removed files and distinguish saved locations from unsaved changes. Finish the owner Uploads manager and account meters using the same accounting rules as the API. Treat JSON as an ordinary upload.

**Exit evidence.** Capture representative desktop and phone views for comparison with the [design fixtures](design.md). Run the [interaction checks](editor-interactions.md), including keyboard-only actions, console filtering, a broken import and a signed-out attempt to upload. Check the real application at these routes.

## 4. Complete discovery, ownership and quotas

- Serve the default Discover feed from its published object. Enter or Search submits public text. Tags and pagination act immediately on the submitted query. Use simple parameterized SQL for these requests and creator pages. Test that typing sends zero requests, a creator byline opens the correct account, and unlisted work appears in neither counts nor results.
- Return all owned summaries and usage in one private response. Filter and sort My playgrounds in the browser. Check the project count and combined storage meters stay accurate while filtering. Complete fork lineage, visibility changes before and after saving, save-time still capture with placeholder fallback, and unavailable states.
- Enforce 200 active owned projects, 50 MiB combined logical bytes per account, 64 files and 512 KiB UTF-8 source per new project, 5 MiB per upload and 60 saves per hour per account. Exercise limit boundaries independently through the API, including fork, claim, deletion and two competing writes near capacity. Use the per-project logical accounting and oversized-import exceptions already specified. [Quota accounting](architecture.md#account-limits)

**Exit evidence.** In staging, publish, unlist, relist and delete a disposable project. Verify the default feed, submitted search, public creator count, direct share link and private library at each transition. Run the full-library and storage-boundary cases with synthetic data.

## 5. Rehearse migration and prepare the release

- Implement frozen-dump import and reconciliation. Preserve case-sensitive slugs, decoded source, settings, timestamps, tags, external script order and visibility. Import owners as null. Publish each share snapshot and seed Discover. Exercise the legacy hash bridge on both hosts and the classic loader on representative old demos.
- Start with synthetic fixtures, then rehearse the full real dump in the restricted local workspace. Restore the dump to an isolated source, import to an empty target and compare every record. Record the dump checksum, counts by visibility, UTF-8 source digests, exceptions, storage and elapsed time including publication. Use actual dump totals. The planning sample of 17,675 projects and 34 oversized programs is a historical cross-check. Require zero unexplained missing rows, source changes, active slug collisions or unlisted leaks. Follow the [migration and rollback procedure](migration.md#rehearsal-and-cutover).
- Deliver a staging-tested candidate and protected production workflow that promotes the same artifacts with production bindings. Supply exact release, verification and rollback commands, the tested commit/digests, staging results and outstanding prerequisites. The owner's cutover follows the timed rehearsal, verified production smoke tests and a restorable independent final backup. Coordinate production deployment and the final freeze with the owner. DNS changes and droplet retirement are owner actions.

**Exit evidence.** Identify the candidate that passed CI and staging, the restricted rehearsal report, and exactly what still requires owner access or scheduling. Report local, hosted CI, staging, physical phone and production evidence separately. A missing credential, device or dump leaves its check pending. Finish independent work and name the smallest input that would unblock the check.

## Tracking and scope

After each milestone, record the integrated `main` commit, commands run, results and links or paths to evidence in the handoff or PR. Make the next unfinished acceptance check identifiable so another agent can resume. Keep ZIP export, history, scheduled maintenance, a Durable Object index and extra launch catalog packs out of the implementation. The owner has already settled these tradeoffs. [Launch decisions](launch-scope.md)

## Goal prompt

**Recommended model and effort.** Use GPT-6.2 Astra with **high** reasoning effort for the implementation agent. The hardest checks cross component boundaries: the editor and isolated runner, database commits and CDN publication, and v1 decoding and v2 playback. Keep one agent accountable for those end-to-end results.

```text
Implement Pixi Playground v2 from scratch in C:\Users\engle\source\repos\playground on the current local main. The consolidated planning commit is aeac2f7. Follow docs/planning/implementation.md and its linked architecture, design, editor interaction, launch scope, catalog and migration guides. Use the release/v1.x worktree for legacy comparisons. Build from the plans without copying or cherry-picking the interrupted v2 implementation.

Work and commit directly on main by default. Use temporary branches or worktrees when useful for parallel work. Merge each one into main, run the relevant checks on the integrated commit, remove the temporary worktree and delete its merged branch. A milestone is complete when its implementation and fixes are on main, its acceptance checks pass and its temporary worktrees and branches are cleaned up. Deploy and identify the staging candidate by its integrated main commit.

Prove the first end-to-end slice on https://staging.pixiplayground.com early. A guest edits a two-file Pixi playground and sees it run, signs in with GitHub, saves it, and opens its shared link in a fresh signed-out browser. Verify that a cold snapshot read uses neither Neon Functions nor SQL, a repeat read hits the CDN, and saving again serves the updated snapshot. Build preview timing instrumentation in this slice. Continue through the remaining milestones.

You may provision staging Neon services, the Free Cloudflare Worker and staging hostnames, the GitHub staging environment and its scoped deployment bindings. Follow docs/operations/operator-secrets.md for the branch credentials, project-wide deployment credential and local encrypted cache. Use synthetic data on hosted staging. Test ownership with one attended GitHub sign-in and a fixture owned by a different app user. Ask me for specific account-holder actions when needed, and for my USB-connected Pixel 10 Pro XL at final device acceptance. Continue independent work while waiting.

Rehearse the full frozen dump locally using docs/planning/migration.md and reconcile every record. Record the candidate commit, artifact digests, commands, hosted CI run, staging results, physical-phone measurements and migration results. Identify the environment in which each check passed.

Deliver a staging-tested candidate on main with all temporary worktrees and branches you created cleaned up, plus exact production promotion and rollback instructions. Coordinate production deployment, the final database freeze, DNS cutover and v1 retirement separately with me.
```
