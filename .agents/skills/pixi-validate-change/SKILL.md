---
name: pixi-validate-change
description: Choose and run Pixi Playground v2 checks for a code, UI, catalog, migration or release-tool change and report what the affected paths proved.
---

Start with the changed paths and their consumers. Use the [workspace map and local commands](../../../README.md) and the [V2 checks workflow](../../../.github/workflows/checks.yml) for setup, runtime versions and check order. Use the [implementation plan](../../../docs/planning/implementation.md) to find the relevant acceptance criteria. For a milestone, integrate fixes on main, rerun affected checks there and clean up the temporary worktrees and branches created for it. Preserve the existing release/v1.x comparison checkout.

| Changed behavior | Exercise |
| --- | --- |
| Editor, draft, preview or shared document | Check the [editor interactions](../../../docs/planning/editor-interactions.md) and [design](../../../docs/planning/design.md). Build shared, runner and web together. In the browser, edit the helper file of the two-file starter, observe its canvas change, and check draft recovery or console behavior when affected. Exercise desktop and phone-viewport layouts for interaction changes. |
| Catalog or compatibility runtime | Check the [catalog](../../../docs/planning/catalog.md), runtime pinning and affected starter/import paths. Compare legacy behavior using release/v1.x when compatibility is involved. |
| API, ownership, visibility or publication | Run the relevant workspace tests and API integration against disposable loopback Postgres. For publication changes, also exercise the edge reader, warm cache and replacement after save. The [architecture](../../../docs/planning/architecture.md) describes which reads should touch object storage, the Function or SQL. |
| Import, reconciliation or historical playback | Run the synthetic [migration integration](../../../migration/README.md). Use the frozen rehearsal when the affected acceptance criterion calls for it. Keep the dump and per-record output on the workstation. |
| Packaging or release evidence | Run `node --test scripts/release/*.test.mjs` and lint. Exercise changed CLIs from a fresh checkout with explicit inputs. For payload changes, pack from the integrated clean commit and verify the package using the [release runbook](../../../docs/operations/release.md). |

Use the root build for cross-workspace changes. Choose lint, typecheck, unit, integration and Playwright checks according to the affected path. The local browser suite uses Chrome or the pinned Chromium and emits `test-results/browser.json`. Record the environment, commit, commands, passed/skipped counts and any remaining gaps. Keep a viewport result labeled as a viewport result. For a release that needs provider observations, attended sign-in or device measurements, use [pixi-release-candidate](../pixi-release-candidate/SKILL.md).
