# Pixi Playground operator credentials

1Password vault **Pixi Playground** (`qdisgutx3gjzgxlvgxof4xtlnm`) is the source of truth. The [profile manifest](../../config/operator-secrets.json) maps fields to environment variables. In PowerShell 7.3+, `./scripts/operator-secrets.ps1 -Action Sources` prints the exact references without contacting the vault.

| 1Password item | Local profiles | Purpose |
| --- | --- | --- |
| Neon Project Deployment | `neon-project` | Project-wide Neon API key in the concealed `api_key` field. Supplies `NEON_API_KEY` for authorized deployment and telemetry access. |
| Neon Staging | `neon-staging`, `endpoints-staging`, `storage-staging` | Staging project and branch IDs, Auth and Function endpoints, and staging bucket bindings. |
| Neon Staging | `database-staging` | Pooled runtime login `pixi_app_staging` on staging. |
| Neon Production | `database-production` | Pooled runtime login `pixi_app_production` on production. |
| Neon Staging | `migration-staging` | Separate direct schema-owner connection for the migration CLI, which reads `MIGRATION_DATABASE_URL`. |

## Set up and run

Both runtime items have a concealed `runtime_database_url` field. Choose one database profile per process. It sets `RUNTIME_DATABASE_URL` for the API and `DATABASE_URL` for tools using that convention. Project `cold-union-61997334` uses staging branch `br-silent-shadow-bdllvhiu` and production branch `br-odd-meadow-bdct06hu`. Each URL names its own branch's pooler and uses TLS hostname verification.

The SQL roles have read/write access to application tables and sequences in `neondb.public`. Neon's default grants cover future objects created by `neondb_owner`. If migrations later run under a different owner, grant the runtime role the required privileges on that owner's current and future application objects as part of the migration setup. The runtime roles cannot create tables in `public` or administer roles. After rotating one role, update its vault field and sync that single profile.

The project deployment key can operate across branches. Bind the intended project and branch IDs explicitly for each deployment or telemetry query. For staging, sync `neon-project` and `neon-staging` under the operator Windows account. An older cached `neon-staging` profile needs a fresh sync because its field set changed. The database profiles keep their existing field contracts.

Fill the remaining branch fields as their services are provisioned and sync the profiles a local consumer needs. Use the connected Cloudflare account for interactive provisioning. Set public origins and IDs in deployment configuration. Put the scoped Cloudflare deploy token directly in the GitHub staging environment and the separate cache-purge token in the staging Function's secrets. Testers sign in directly with GitHub. See the [staging ownership procedure](../planning/implementation.md#verify-ownership-and-github-sign-in). The rehearsal SQL file and checksum are ordinary local files. See the [verified dump and importer inputs](../planning/migration.md#local-rehearsal-input). Cache status measures local availability only.

```powershell
$ops = 'C:/Users/engle/source/repos/playground/scripts/operator-secrets.ps1'
& $ops -Action Sources -Profile migration-staging
& $ops -Action Sync -Profile migration-staging
& $ops -Action Status
```

Routine consumers can use the cache while 1Password is locked. From the implementation worktree, supply the relevant test or tool to the wrapper. For example, launch a staging database consumer with `-Action Run -Profile database-staging` and pass its executable and arguments.

After rotating a field, explicitly sync its profile. To discard a local snapshot run `& $ops -Action Clear -Profile database-staging`. The Windows DPAPI CurrentUser cache lives at `%LOCALAPPDATA%\PixiPlayground\secrets` and is shared by this operator's worktrees. A refresh replaces one encrypted file atomically after reading every required field. A failed refresh preserves the previous snapshot. Run injects selected fields into one child process. Programs running as the same Windows identity can use this cache while the vault is locked. Clearing removes the local copy. Revoke or rotate upstream credentials at the provider.

Hosted GitHub Actions uses its staging environment secrets. Keep the workstation cache and real dump out of CI. Verify hosted bindings with a real staging deployment and browser OAuth flow.
