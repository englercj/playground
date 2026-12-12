# Pixi Playground operator credentials

1Password vault **Pixi Playground** (`qdisgutx3gjzgxlvgxof4xtlnm`) is the source of truth. The [profile manifest](../../config/operator-secrets.json) maps fields to environment variables. From the checkout root in PowerShell 7.3+ on Windows, `./scripts/operator-secrets.ps1 -Action Sources` prints the exact references without contacting the vault.

| 1Password item | Local profiles | Purpose |
| --- | --- | --- |
| Neon Project Deployment | `neon-project` | Project-wide Neon API key in the concealed `api_key` field. Supplies `NEON_API_KEY` for authorized deployment and telemetry access. |
| Neon Staging | `neon-staging`, `endpoints-staging`, `storage-staging` | Staging project and branch IDs, Auth and Function endpoints, and staging bucket bindings. |
| Neon Staging | `database-staging` | Pooled runtime login `pixi_app` on staging. |
| Neon Production | `database-production` | Pooled runtime login `pixi_app` on production. |
| Neon Staging | `migration-staging` | Separate direct schema-owner connection for the migration CLI, which reads `MIGRATION_DATABASE_URL`. |

## Branch logins

Both branches use `pixi_migrate` (direct) and `pixi_app` (pooled). Keep passwords independent. With owner approval, use the following once on the empty production parent. The provisioning step grants schema creation to the migrator and default table and sequence access to the runtime. It leaves existing logins intact.

```powershell
$ops = './scripts/operator-secrets.ps1'
& $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--create-empty-production-roles')
& $ops -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--refresh-production')
& $ops -Action Sync -Profile database-production
```

The [staging reset](../../migration/README.md#hosted-staging-rehearsal) refreshes staging bindings after successful deployment. To retry just that step after a vault timeout, run the following with 1Password unlocked. The update reads and edits the matching item in memory and syncs the changed profiles in one grouped read. Check each command succeeded before continuing.

```powershell
& ./scripts/operator-secrets.ps1 -Action Run -Profile neon-project -Command node -ArgumentList @('scripts/operator/refresh-logins.mjs','--refresh-staging')
& ./scripts/operator-secrets.ps1 -Action Sync -Profile database-staging,migration-staging,storage-staging,endpoints-staging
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

Hosted GitHub Actions uses its staging environment secrets. Keep the workstation cache and real dump out of CI. Verify hosted bindings with a real staging deployment and browser OAuth flow.
