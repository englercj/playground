# Pixi Playground

Pixi Playground runs editable JavaScript and TypeScript playgrounds in a browser sandbox. Guests can edit a two-file Pixi starter locally. GitHub sign-in enables Save, Fork, Claim and uploads. Shared links and the first Discover page read published JSON through Cloudflare.

## Run locally

Use Node 24.24.0, npm 11.21.3, Git LFS, and Docker with Linux containers. Run the following in PowerShell from the checkout. The Compose database listens on loopback. These credentials are for disposable local data.

```powershell
git lfs pull
npm ci --ignore-scripts
docker compose up -d --wait
$env:LOCAL_DATABASE_URL = 'postgres://playground:local-playground@127.0.0.1:55432/playground'
$env:MIGRATION_DATABASE_URL = $env:LOCAL_DATABASE_URL
$env:TEST_DATABASE_URL = $env:LOCAL_DATABASE_URL
npm run build
npm run migrate
node scripts/local.mjs
```

Open [Discover](http://127.0.0.1:4173/) or the [guest editor](http://127.0.0.1:4173/new). The local server applies migrations and seeds three synthetic projects in the specified loopback database. It serves the compiled UI, the real edge router and a filesystem object store. Local GitHub sign-in is disabled. The integration suite uses two synthetic identities and a loopback signing-key endpoint. Staging exercises the managed OAuth provider. For frontend development, `npm run dev` starts Vite. Set `LOCAL_API_ORIGIN=http://127.0.0.1:4173` to use the running local server.

| Package | Responsibility |
| --- | --- |
| `shared/` | Manifest validation, starter, runtime lock and project paths |
| `web/` | Preact UI, Monaco, local drafts and esbuild-WASM worker |
| `runner/` | Independent, scripts-only preview bootstrap |
| `api/` | Neon Function, local HTTP entry, SQL migrations, transactions, publication and fixtures |
| `edge/` | Cloudflare request routing, object signatures, media headers and edge cache |
| `migration/` | Frozen MySQL import, source reconciliation, publication and v1 playback checks |

## Verify

Run these in a second shell with the same three database variables. The API integration suite creates its own roles and isolated schemas inside the disposable database. If a local server is already on port 4173 the browser suite can reuse it.

```powershell
npm run lint
npm run typecheck
npm test
npm run test:integration -w api
./migration/test/integration.ps1
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:browser
```

For machines without Chrome, install the pinned browser using `npx playwright install chromium` and omit `PLAYWRIGHT_CHANNEL`. The frozen importer and v1 comparison commands are in the [migration runbook](migration/README.md). CI uses the synthetic SQL fixture. The real dump and per-record evidence stay on the operator workstation. Run `docker compose stop` when finished with local Postgres.

## Release

Use the [v2 launch checklist](docs/operations/launch-readiness.md) to resume acceptance, check remaining production work and record cutover decisions.

GitHub Actions builds a candidate from an integrated commit on `main`. The release artifact contains a per-file SHA-256 manifest, migration version, web assets, [legacy runtime fallbacks](docs/planning/catalog.md), Worker, Function and importer. The staging and production workflows verify those bytes before deployment. The infrastructure configuration names the exact Neon project, branch and hostnames for each environment. See [promotion and rollback](docs/operations/release.md), [operator credentials](docs/operations/operator-secrets.md), [attended staging acceptance](api/acceptance/README.md) and the [implementation plan](docs/planning/implementation.md).

The original application is available at `release/v1.x` on the `v1.6.3` baseline. The design fixtures and bunny artwork use Git LFS.
