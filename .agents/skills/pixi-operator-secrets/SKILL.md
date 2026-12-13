---
name: pixi-operator-secrets
description: Find and sync Pixi Playground Neon staging and production credentials, or run a local tool with their encrypted Windows cache.
---

Use PowerShell 7.3+ and the [operator script](../../../scripts/operator-secrets.ps1). Run from the checkout under test. Resolve the wrapper with `$ops = Join-Path (git rev-parse --show-toplevel) 'scripts/operator-secrets.ps1'` and invoke it with `& $ops`.

1. Use `-Action Sources` for item and field references, and `-Action Status` for local cache availability. Both work with 1Password locked.
2. For an authorized consumer, use `-Action Run -Profile <name> -Command <executable> -ArgumentList @(...)`. Select only the profiles needed. The child inherits the working directory and receives the fields through its environment. Use a command that keeps those values out of logs.
3. An attended `-Action Sync -Profile <name>` reads the selected fields from the Pixi vault under the operator Windows identity. Sync after rotation. Report a missing item or field by name. Keep ACLs owner-only.
4. Follow the [attended staging procedure](../../../api/acceptance/README.md) for GitHub sign-in and the foreign-owner fixture. The tester handles credentials and MFA. Use the [restricted rehearsal procedure](../../../migration/README.md#restricted-workstation-rehearsal) for private SQL and its independent checksum. Keep dumps, per-record evidence and browser sessions out of commits, CI and shared staging.

Choose one runtime profile per process: `database-staging` or `database-production`. Both set `RUNTIME_DATABASE_URL` and its `DATABASE_URL` alias from the selected branch. Use a separate migration profile for DDL.

The `neon-project` profile reads the project-wide `NEON_API_KEY` from `Neon Project Deployment/api_key`. Combine it with `neon-staging` or `neon-production` for branch IDs. Use only one environment per process. Both items have matching database, migration, storage, Auth and endpoint profiles. Choose either Auth alone or the endpoint pair. Interactive Cloudflare provisioning uses the connected account. Hosted releases use GitHub environment secrets.

Use the [branch refresh commands](../../../docs/operations/operator-secrets.md#refresh-branch-credentials) after a reset or rotation. Before the first production deployment, sync `auth-production` and leave `endpoints-production` pending. After deployment, refresh the item and include the endpoint pair in the grouped sync. Verify the cache without exposing values. Retrying a vault update does not require resetting the branch.

See the [operations guide](../../../docs/operations/operator-secrets.md) for the profile map and commands.
