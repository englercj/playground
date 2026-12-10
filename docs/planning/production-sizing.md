# Production archive size and Neon wake-time estimate

**Planning baseline · December 6, 2026.** The current archive fits comfortably in Neon Free on storage. A PostgreSQL 18 rehearsal of the imported project relations used **79.27 MiB with inline JSONB source** and **58.18 MiB with shared file blobs**. Both rehearsal schemas included revision rows. The selected launch schema stores only the current document and still needs a full-import measurement. Recent API timing projects to **about 55 awake hours per 30 days**, or **13.7 CU-hours at 0.25 CU**. The largest uncertainty for v2 is how often a gallery visit or sign-in will reach Postgres. [Provider comparison](exploration.md) · [Neon pricing](https://neon.com/pricing)

## What is in MySQL

Read-only production queries measured table allocations and examined every current source body in primary-key order. All sizes below use MiB (1,048,576 bytes). Provider GB limits use the units on their price sheets.

| Measure | Result |
| --- | ---: |
| Playgrounds | 17,675 total · 17,351 public · 324 unlisted |
| MySQL data and index allocation, all five schema tables | 105.53 MiB |
| Logical source bytes in the original encoding | 78,989,400 bytes · 75.33 MiB |
| Distinct SHA-256 source bodies | 11,771 · 45.76 MiB |
| Extra byte-identical copies | 5,904 across 1,331 repeated-body groups · 29.57 MiB reclaimable (39.3% of source bytes) |
| Largest group | 2,165 playgrounds share one exact body |
| Source size, median / p95 / p99 / largest | 1,121 / 7,270 / 50,613 / 1,020,449 bytes |
| Above launch 512 KiB new-project limit | 34 playgrounds · 23.62 MiB collectively · 31.4% of source bytes |
| External script references | 1,983 rows · 450 distinct byte-exact URLs · no tag rows or tag links |

Exact source matches can have different runtime versions, external scripts, titles, authors and visibility. Share the file bytes while preserving every project and its settings. V1's version counters sum to 131,395, but only the current 17,675 bodies are available as migration baselines.

**Encoding matters.** Production declares `contents` as MySQL `latin1`. Treating the raw column bytes as UTF-8 failed in the first PostgreSQL JSONB rehearsal. MySQL's explicit conversion to `utf8mb4` changed 226 bodies, producing 79,002,325 bytes and the same 11,771 distinct bodies. The second rehearsal reconciled all rows against their original digests. Record the original-byte SHA-256 in the ledger and hash the decoded, UTF-8 file separately for v2. Compare v1 API text with import output on non-ASCII fixtures. Preserve line endings, whitespace and Unicode code points. Retain the original backup for byte-level recovery.

### Similar files and embedded media

At least **2,168 distinct bodies** (18.4% of the 11,771) have a different neighbor with at least 90% matching bytes across an unchanged prefix and suffix. The test deduplicated first, sorted bodies in forward and reversed byte order, and compared the four preceding neighbors in each ordering. It required at least 64 bytes in the shorter file and divided the nonoverlapping matched bytes by the longer length. This detects many single-region edits and misses some multi-region edits. The percentage describes participating files. It cannot be multiplied by archive size to estimate delta-compression savings.

389 playgrounds contain the literal `base64,`; their source totals 31.16 MiB. After collapsing exact source duplicates, a stricter scan recognized 372 contiguous Base64 data URIs across 215 distinct files. Their payload text occupies 12.16 MiB, decodes to 9.12 MiB, and contains **182 distinct binaries totaling 5.40 MiB**. This scan required a decodable payload of at least 32 bytes and checked its Base64 round-trip. Concatenated strings and external resources are outside the count. Preserve imported code verbatim. An optional editor action can extract an image into Uploads in the working copy, show the proposed edit and check the render before saving.

## Measured PostgreSQL storage

A local, network-isolated PostgreSQL 18 container used RAM-only database storage. Both layouts used the same real project metadata, slugs, bylines, flags, external URLs, timestamps, import ledger and one baseline revision per project. Source was converted to UTF-8 on the MySQL side. The approved migration drops unsupported bylines, flags and counters. These historical measurements include those fields. Sizes use `pg_total_relation_size`, including each measured table's indexes and TOAST storage, with default `pglz` compression. The container was removed after measurement. [PostgreSQL TOAST storage](https://www.postgresql.org/docs/18/storage-toast.html)

| Rehearsal | Inline source in revision JSONB | Manifest plus shared file blobs |
| --- | ---: | ---: |
| Imported baseline, 17,675 projects and revisions | 79.27 MiB | **58.18 MiB** |
| Same projects after one additional settings-only save each | 145.03 MiB | **67.58 MiB** |
| Increment for the 17,675 saves | 65.77 MiB | **9.40 MiB** |

The shared layout used 13.59 MiB for common project and ledger relations, 35.47 MiB for source blobs and 9.12 MiB for revisions and file references. It saved 21.09 MiB (26.6%) at import and about 86% of incremental bytes in the settings-only experiment. A real edit to a unique single-file demo writes a new whole file. Multi-file edits and forks can reuse every unchanged file. As a separate compression check, gzip level 6 per original body totaled 37.89 MiB across all copies and 21.21 MiB across distinct copies.

These are application relation sizes from a representative schema. Neon metering also depends on system catalogs, auth, additional indexes, maintenance churn, branches and recovery history. Thumbnails and uploaded media use a separate allowance. For example, one 64 KiB still for each existing public project would consume **1.14 GB** before additional revisions. Generate stored stills only as part of an authenticated owner action. Measure the full production import before cutover in Neon's console before setting a production budget.

### Launch storage decision

1. Store the complete editable text for each path in the playground row’s JSONB document. Save replaces this current document. Fork copies it into an independent playground. Revision history is deferred. [Document example](launch-scope.md#what-goes-into-the-jsonb-document)
2. Use the inline-source rehearsal above as the planning comparison. The 21.09 MiB saved by sharing source blobs across the imported archive does not justify a separate file store at launch. The additional-revision experiment measures retained history, which v2 will not write at launch.
3. Put uploaded files and generated stills in object storage. Use a verified byte digest for deduplication. Publish verified files once under immutable media URLs and cache reads at Cloudflare. Keep digest lookup internal and charge logical bytes to account quotas. CDN misses consume origin transfer. Measure texture hit rate separately from the historical API replay. Each fork owns its source document and retains references to its media. Save and delete release superseded references inline. Never expose an API that confirms another user's private hash.
4. Admit all 34 oversized imports under a grandfathered read and playback rule. Allow metadata edits and lossless forks without rejecting unchanged legacy bytes. Apply new-project caps to new or enlarged content. The largest existing file is below 1 MiB, so the baseline does not justify a separate large-source storage service.

## How often would Neon be awake?

Cloudflare's GraphQL Analytics API supplied minute buckets for visitor requests to the v1 playground and tag API routes on the apex and www hosts. For the latest seven complete UTC days, **November 30 through December 6**, all API buckets reported sample interval 1. We merged overlapping five-minute windows beginning at each qualifying request minute. A request arriving three minutes after another extends the window by three minutes. This models short queries and Neon's five-minute idle timeout. It estimates compute time from HTTP activity rather than measuring DB connections or cold-start latency. [Cloudflare sampling](https://developers.cloudflare.com/analytics/graphql-api/sampling/) · [Neon scale to zero](https://neon.com/docs/introduction/scale-to-zero)

| Replay of the seven-day trace | Requests | Awake in week | Awake per 30 days | CU-hours at 0.25 / 0.5 average CU |
| --- | ---: | ---: | ---: | ---: |
| Current API origin responses eligible for a DB lookup | 166 | 12 h 46 min | **54.7 h** | **13.7 / 27.4** |
| Every eligible API read queries Postgres, including current cache hits | 180 | 13 h 12 min | **56.6 h** | **14.1 / 28.3** |
| Above plus one gallery DB query for each observed site-entry minute | 180 API + ~915 entry requests | 48 h 02 min | **205.9 h** | **51.5 / 102.9** |

The origin replay had 165 successful GETs, one GET returning 404 and 142 separate awake periods (about 20 per day). The 14 other API reads were edge hits. No new playgrounds or saved updates appear in MySQL in that seven-day window. The gallery scenario models what happens if v2 turns a previously static entry into a database read. V1's hash routing makes gallery visits indistinguishable from shared-link landings at the edge. Root and index.html traffic included bots and 12 sampled buckets, so this scenario is a sensitivity test. API requests and page views in the same five-minute window share the same wake.

**Longer-window cross-check.** During November 7–December 6 UTC, Cloudflare estimated 431 eligible origin API requests. Older minute buckets reported sample intervals up to 10. Merging the *observed* occupied minutes gives 20.35 awake hours; placing each of the 431 estimated requests in isolation would give 35.92 hours. The first figure misses unobserved timings, and the second depends on a sampled count. The recent unsampled week ran busier. Use its **55–57 hours/month** for today's API planning and review again after launch. MySQL has 12 creations and 12 rows last updated in those 30 days. Their retained creation/latest-update timestamps alone yield only 61 awake minutes and omit reads and intermediate updates.

**Operating decision.** Serve the default gallery from a cached published summary or static feed refreshed after committed public changes. Run public search, tag filters, creator pages and later result pages directly against Postgres on demand. Include those uncached queries in the v2 wake-time measurement. A background job that polls Postgres every five minutes could hold it awake for a full 720-hour month, consuming 180 CU-hours even at 0.25 CU. Launch uses request-triggered publication and has zero scheduled maintenance wakes. Publishing the current project snapshot also removes shared-link opens from the SQL path, including cold CDN misses. The 166 eligible origin responses cover multiple v1 routes. Their timing alone cannot quantify the incremental savings. Replay five-minute windows using only observed v2 SQL-reaching operations, including authenticated writes, searches, auth and other user-driven DB operations. Compare actual CU-hours against the baseline alongside edge reads, object GETs, stored snapshot bytes, and transfer. A provider wake is triggered by database activity after suspension, and the actual CU size can increase under load.

Neon Free currently includes 100 CU-hours per project, 1 GB Postgres storage, 5 GB object storage and 5 GB public transfer. At 0.25 CU the compute budget buys 400 awake hours. On Launch, using the observed API projection, compute alone would be about **$1.45/month** (13.7 × $0.106); the gallery sensitivity at 0.25 CU would be about **$5.46/month**. Treat all of these as estimates pending actual Neon capacity/egress meters. [Neon pricing](https://neon.com/pricing)

## Repeating the measurement

Use a transaction-consistent read-only scan ordered by the MySQL primary key. Collect exact row counts, `OCTET_LENGTH(contents)`, `SHA2(BINARY contents,256)`, `SHA2(BINARY CONVERT(contents USING utf8mb4),256)` and original timestamps. Use `information_schema.tables` for allocated bytes; its InnoDB row counts are approximate. Compare digests and counts on the rehearsal layouts when reproducing this comparison. For billable size include the entire staging database and compare against the provider's storage meter.

For the request replay, query `httpRequestsAdaptiveGroups` one UTC day at a time, grouped by `datetimeMinute`, method, cache status, edge and origin status. Restrict to `requestSource=eyeball` and the two app hosts. Filter to the exact v1 create/search paths and the playground/tag item path prefixes. Count eligible GET/POST/PUT responses with status 200, 201, 304, 404 or 500; origin status zero skips an origin wake. Report sample intervals, collapse shared minutes, sum the union of the five-minute intervals, then multiply by 30/7 and average CU. Do not multiply Cloudflare's estimated counts by the sample interval again. Preserve only aggregate measurements in planning records.
