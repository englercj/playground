# Pixi Playground

Write JavaScript or TypeScript, see PixiJS render as you edit, and share a playground by URL. Guests can edit and recover drafts locally. The hosted app uses GitHub sign-in to save, fork, claim and upload files.

## Run the guest editor

Use [Node.js 24.24.0](.node-version), [npm 11.21.3](package.json) and Git LFS for the bunny icon. Run commands from the repository root. The editor works without Docker, cloud credentials or a database.

```sh
git lfs pull
npm ci --ignore-scripts
npm run build
node scripts/local.mjs
```

Open [the spiral galaxy](http://127.0.0.1:4173/new) and edit `src/orbit.ts`. The arrow beside **New playground** also offers a blank canvas, animated text, a bouncing ball and pointer painting. Each starter keeps a separate local draft. The first preview downloads PixiJS from jsDelivr. The local server serves the compiled app on port 4173 and media on 4174. Stop it with Ctrl+C.

For live UI development after the first build, run `npm run dev` and open `/new` at the URL Vite prints. Rebuild after changing shared code or the preview runner.

## Run Discover and the API

On desktop, hover over a public tile image for 1.5 seconds to run a sandboxed preview. Move away or press Escape to stop. Touch and reduced-motion layouts keep the still image. Hover previews use the editor sandbox and can load the playground’s external scripts and resources. If playback fails, the tile keeps its still image.

For seeded playgrounds, start Docker with Linux containers and run the following in PowerShell from the checkout. Stop any previous local server first.

```powershell
docker compose up -d --wait
$env:LOCAL_DATABASE_URL = 'postgres://playground:local-playground@127.0.0.1:55432/playground'
node scripts/local.mjs
```

Open [Discover](http://127.0.0.1:4173/). The server migrates the disposable loopback database, seeds three synthetic playgrounds and routes requests through the Worker with a local object store. Local GitHub sign-in is disabled. To use the API with Vite, set `$env:LOCAL_API_ORIGIN = 'http://127.0.0.1:4173'` in a second terminal before starting Vite.

## Check a change

```sh
npm run lint
npm run typecheck
npm test
```

For integration and browser tests, stop the local server and keep the database running. Use the same PowerShell session with `LOCAL_DATABASE_URL` set above. Playwright starts the server automatically.

```powershell
$env:TEST_DATABASE_URL = $env:LOCAL_DATABASE_URL
npm run test:integration -w api
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:browser
docker compose stop
```

Without Chrome, install Chromium with `npx playwright install chromium` and leave `PLAYWRIGHT_CHANNEL` unset. API tests create isolated schemas and roles. Browser tests cover desktop and a phone viewport. For importer changes, also run [the synthetic migration](migration/README.md). See [CI](.github/workflows/checks.yml) for the full sequence.

## Find your way around

| Directory | Responsibility |
| --- | --- |
| [web](web) | Preact UI, Monaco, browser drafts and the esbuild worker |
| [runner](runner) | Sandboxed preview, console and frame timing |
| [shared](shared) | Starter, document validation, runtime selection and paths |
| [api](api) and [migrations](migrations) | Accounts, saves, publication and PostgreSQL schema |
| [edge](edge) | Cloudflare routing, object reads, caching and media |
| [migration](migration) | Legacy MySQL import, reconciliation and playback |
| [scripts/release](scripts/release) | Build artifacts, deployment and verification |

Read [how the app works](docs/architecture.md) and [how PixiJS versions resolve](docs/runtime.md). The [repository skills](.agents/skills) cover validation, credential handling and release evidence.

## Operations

- [Staging acceptance](api/acceptance/README.md) and [operator credentials](docs/operations/operator-secrets.md)
- [Release evidence](docs/operations/release-evidence.md) and [promotion and forward recovery](docs/operations/release.md)
- [First v2 launch checklist](docs/operations/launch-readiness.md) and [v1 migration](migration/README.md)

The [original bunny artwork](web/brand/pixel-bunny.png) is separate from the [small icon](web/public/bunny-64.png) shipped to browsers. The v1 code remains on `release/v1.x` for compatibility testing. Keep real backups, per-record reports and credentials outside the checkout.
