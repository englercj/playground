# V1 compatibility

Use the [migration runbook](README.md) to rehearse and verify an import. The [reader](src/source.mjs) decodes MySQL data and the [transfer](src/transfer.mjs) writes and reconciles the target.

## Record mapping

| V1 data | V2 behavior |
| --- | --- |
| Exclusions | [Skip decisions](README.md#reusable-migration-decisions) account for invalid `e` selectors and both unchanged and explicitly reviewed public starter copies. Old links to excluded rows will be unavailable. |
| ID and slug | The import ledger preserves the MySQL ID. The new UUID is internal. Keep the exact slug, including case. |
| Contents, Pixi version and auto-update | Preserve decoded source as `demo.js` in a classic document, with the live-update setting and a concrete version for `release`, `master` and `Master`. Audit the original selector in the private lookup. Compare both raw and decoded hashes. |
| Name, description and author | Preserve nullable title and description. Discard the free-form author. Imported playgrounds start unclaimed. |
| Visibility and editorial flags | Only explicit public records enter Discover. Everything else is unlisted. Featured and official flags are retired. |
| Timestamps and counters | Preserve UTC creation and update times and the available source revision. Discard obsolete counters and lock versions. |
| Tags | Reconcile historical names and joins even though the editor no longer offers tagging. Report duplicate or orphaned relations. |
| External scripts | Preserve IDs, URLs and order by ascending source ID. Compare representative multi-script joins and playback against v1. |

Check that oversized imports can open without truncation. Verify the largest source through the deployed API before release. Record exceptions by source ID in the restricted rehearsal output. Check the [runtime audit](README.md#legacy-playback) separately from record preservation.

## Links and ownership

The fragment in an old bookmark never reaches the server. After the host redirect, the [browser route handler](../web/src/routes.ts) translates `/#/edit/<slug>` to `/p/<slug>`, `/#/edit` to `/new` and `/#/search?q=…` to a Discover search. Test both hostnames with mixed-case public and unlisted slugs, missing slugs and search terms. The owner confirmed that the hosted v1 page was the only supported client of the v1 API. Preserve old page links when retiring the API.

Any signed-in account with enough project slots and storage may claim an active unowned import. Competing claims must produce one owner. Confirm the winning account can edit at the existing link and another account can fork without modifying the parent. Use the [staging fixtures](../api/acceptance/README.md) for hosted checks.
