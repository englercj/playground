# Pixi Playground operator credentials

1Password vault **Pixi Playground** (`qdisgutx3gjzgxlvgxof4xtlnm`) is the source of truth. The [profile manifest](../../config/operator-secrets.json) maps fields to environment variables. From the checkout root in PowerShell 7.3+ on Windows, `./scripts/operator-secrets.ps1 -Action Sources` prints the exact references without contacting the vault.

| Staging profile | Production profile | Purpose |
| --- | --- | --- |
| `neon-staging` | `neon-production` | Project and branch IDs |
| `database-staging` | `database-production` | Pooled runtime login for `pixi_app` |
| `migration-staging` | `migration-production` | Direct schema-owner login for `pixi_migrate` |
| `storage-staging` | `storage-production` | Branch publisher, storage endpoint and both bucket names |
| `auth-staging` | `auth-production` | Auth URL alone, available before deploying the Function |
| `endpoints-staging` | `endpoints-production` | Auth and active Function URLs |

Each column reads its own 1Password item, **Neon Staging** or **Neon Production**. The separate `neon-project` profile reads the project-wide API key from **Neon Project Deployment**. Combine it with one branch's profiles when needed. Choose either Auth alone or the endpoint pair for a command because they supply the same Auth variable.

## Refresh branch credentials

Run from the repository root with 1Password unlocked. The refresh uses the existing project cache to validate the branch, SQL roles, publisher and CDN reader scopes, Auth and Function. It updates only the selected item. It preserves notes, conceals database URLs and storage credentials and orders the shared fields identically. Refreshing never provisions a role, rotates a key or deploys an app.

```powershell
$ops = Join-Path (git rev-parse --show-toplevel) 'scripts/operator-secrets.ps1'
& $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--refresh-production')
if ($LASTEXITCODE -ne 0) { throw 'Production refresh failed' }
$profiles = @('neon-production','database-production','migration-production','storage-production','auth-production')
# After the first full deployment, include the following profile in this same sync.
# $profiles += 'endpoints-production'
& $ops -Action Sync -Profile $profiles
```

Before the first production deployment, the Function URL is unavailable and `endpoints-production` should be missing. After the first full deployment, rerun the refresh and uncomment the endpoints line. The refresh appends `function_url` as the last field. If a previously recorded Function disappears, investigate the deployment before syncing. The hosted workflow obtains its own bindings and cannot update the local vault or cache.

The [staging reset](../../migration/README.md#hosted-staging-rehearsal) runs the staging equivalent. To retry just this step after a vault timeout, run the following without another reset.

```powershell
$ops = Join-Path (git rev-parse --show-toplevel) 'scripts/operator-secrets.ps1'
& $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--refresh-staging')
if ($LASTEXITCODE -ne 0) { throw 'Staging refresh failed' }
& $ops -Action Sync -Profile neon-staging,database-staging,migration-staging,storage-staging,auth-staging,endpoints-staging
```

## Branch logins

Both branches use `pixi_migrate` (direct) and `pixi_app` (pooled). Keep passwords independent. With owner approval, the one-time setup for an empty production parent grants schema creation to the migrator and default table and sequence access to the runtime. It leaves existing logins intact. Once the other services are ready, use the refresh procedure above.

```powershell
$ops = Join-Path (git rev-parse --show-toplevel) 'scripts/operator-secrets.ps1'
& $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--create-empty-production-roles')
```

## Set up and run

Both runtime items have a concealed `runtime_database_url` field. Choose one database profile per process. It sets `RUNTIME_DATABASE_URL` for the API and `DATABASE_URL` for tools using that convention. Project `cold-union-61997334` uses staging branch `br-silent-shadow-bdllvhiu` and production branch `br-odd-meadow-bdct06hu`. Each URL names its own branch's pooler and uses TLS hostname verification.

The SQL roles have read/write access to application tables and sequences in `neondb.public`. Neon's default grants cover future objects created by `neondb_owner`. If migrations later run under a different owner, grant the runtime role the required privileges on that owner's current and future application objects as part of the migration setup. The runtime roles cannot create tables in `public` or administer roles. After rotating one role, update its vault field and sync that single profile.

The project deployment key can operate across branches. Bind the intended project and branch IDs explicitly for each deployment or telemetry query. For staging, sync `neon-project` and `neon-staging` under the operator Windows account. Sync a profile again whenever its field set changes.

Fill the remaining branch fields as their services are provisioned and sync the profiles a local consumer needs. Use the connected Cloudflare account for interactive provisioning. Set public origins and IDs in deployment configuration. Each [GitHub deployment environment](release.md#build-and-deploy-staging) stores its own `CLOUDFLARE_API_TOKEN` for deployment and separate zone-only `CF_PURGE_TOKEN` for invalidating published content. Both environments use the same project-wide `NEON_API_KEY`. Review and rotate it in both when replacing the vault field. Production requires owner review and a protected `v2.*` tag. Check the [launch checklist](launch-readiness.md) for expiry and rotation decisions. The deployment binds the purge token to the Function. Testers sign in directly with GitHub. See [attended staging acceptance](../../api/acceptance/README.md). Keep [rehearsal backups and checksums](../../migration/README.md#restricted-workstation-rehearsal) outside the checkout. Cache status measures local availability only.

```powershell
$ops = Join-Path (git rev-parse --show-toplevel) 'scripts/operator-secrets.ps1'
& $ops -Action Sources -Profile migration-staging
& $ops -Action Sync -Profile migration-staging
& $ops -Action Status
```

Routine consumers can use the cache while 1Password is locked. From the checkout under test, supply the relevant test or tool to the wrapper. For example, launch a staging database consumer with `-Action Run -Profile database-staging` and pass its executable and arguments.

After rotating a field, explicitly sync its profile. Group affected profiles in a single call, for example `& $ops -Action Sync -Profile @('database-staging','migration-staging','storage-staging')`. Sync makes one CLI read per distinct vault item and requests only the selected fields. Status and Run use only the encrypted local cache. The v1 MySQL export uses the separate v1 operator login. To discard a local snapshot run `& $ops -Action Clear -Profile database-staging`. The Windows DPAPI CurrentUser cache lives at `%LOCALAPPDATA%\PixiPlayground\secrets` and is shared by this operator's worktrees. A refresh replaces one encrypted file atomically after reading every required field. A failed refresh preserves the previous snapshot. Run injects selected fields into one child process. Programs running as the same Windows identity can use this cache while the vault is locked. Clearing removes the local copy. Revoke or rotate upstream credentials at the provider.

Hosted GitHub Actions uses the selected GitHub environment secrets. Keep the workstation cache and real dump out of CI. Verify hosted bindings with a real staging deployment and browser OAuth flow.
