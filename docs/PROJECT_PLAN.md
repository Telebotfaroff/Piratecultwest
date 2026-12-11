# Piratecultwest — Project Plan

**Status:** Planning only — no application code implemented  
**Target branch:** `main`  
**Primary runtime:** Node.js  
**Primary database:** SQLite  
**Public catalog:** Cloudflare Workers + D1 + R2 (thumbnail storage only)  
**Video storage and delivery:** Telegram archive channels

---

## 1. Product goal

Build a Telegram-based video catalog and delivery platform with:

- One central admin bot.
- Multiple delivery bots to distribute Telegram delivery traffic.
- A public website where users can browse and search the catalog.
- Search and delivery through Telegram.
- A single authoritative SQLite database.
- Automatic Telegram-channel indexing for new posts.
- Force-subscription, URL-shortener verification, premium memberships, and referrals.
- Automated Telegram database backups and a tested restore process.
- A public Cloudflare catalog that displays metadata and thumbnails, never streams or hosts the videos.

The website and Telegram bots must use the same user, catalog, membership, and policy data.

## 2. High-level architecture

```text
                         ┌──────────────────────────┐
                         │     Public Website       │
                         │ Cloudflare Worker UI/API │
                         └────────────┬─────────────┘
                                      │ Public catalog API
                                      ▼
                         ┌──────────────────────────┐
                         │ Cloudflare D1 catalog    │
                         │ metadata mirror only     │
                         └──────────────────────────┘
                                      ▲
                                      │ Authenticated catalog sync
                                      │
┌─────────────────┐       ┌──────────┴──────────────┐
│ Main Admin Bot  │──────▶│ Node.js Central Backend│
└─────────────────┘       │ API + job coordination  │
                          └──────────┬──────────────┘
┌─────────────────┐                 │
│ Delivery Bot A  │─────────────────┤
└─────────────────┘                 │
┌─────────────────┐                 │
│ Delivery Bot B  │─────────────────┤
└─────────────────┘                 │
                                    ▼
                          ┌────────────────────────┐
                          │ Authoritative SQLite   │
                          │ users, videos, plans,  │
                          │ referrals, settings... │
                          └────────────────────────┘
                                    ▲
                                    │ New channel-post updates
                          ┌─────────┴──────────────┐
                          │ Telegram Bot API       │
                          │ Archive channel bots   │
                          └────────────────────────┘

                          Cloudflare R2
                          └─ thumbnails only
```

### Architecture rules

1. SQLite is the authoritative database. Do not create independent SQLite copies for separate delivery bots.
2. The Node.js backend owns database reads/writes, policy checks, job coordination, and catalog synchronization.
3. The admin bot and delivery bots communicate with the backend through authenticated internal APIs.
4. Cloudflare D1 is a read-optimized public catalog mirror, not a second source of truth.
5. Cloudflare R2 stores thumbnails only. Video files remain in Telegram archive channels.
6. Never expose bot tokens, internal API credentials, private user fields, payment evidence, Telegram file IDs, or admin data in the public catalog.
7. Keep indexing, delivery, and catalog synchronization as separate jobs so a slow website sync cannot block Telegram delivery.

## 3. Main modules and features

### 3.1 Main admin bot

The main bot is the control center, not the delivery bottleneck.

Planned capabilities:

- Admin-only access with Telegram ID allow-list.
- Add, configure, disable, remove, and inspect delivery bots.
- Manage archive channels and indexing configuration.
- Manage force-subscription channels.
- Configure URL shortener providers and verification duration.
- Create premium plans and review manual membership requests.
- Configure referral rewards and inspect referral activity.
- View users, video counts, delivery statistics, and system health.
- Send announcements and enable/disable maintenance mode.
- Start backup, inspect backup history, and initiate a controlled restore.
- View admin activity/audit logs.

All privileged commands and callbacks must be checked server-side. Hiding an admin button is not an authorization check.

### 3.2 Multiple delivery bots

Purpose: distribute user-facing delivery requests across several Telegram bots.

Planned behavior:

- All delivery bots use the same central backend and authoritative data.
- Backend assigns each request to an eligible bot.
- Selection considers bot health, current workload, configured capacity, and recent failures.
- If a bot becomes unavailable, retry through another eligible bot where safe.
- Track bot status, last heartbeat, active jobs, successes, failures, and latency.
- Admin can pause a bot without deleting its configuration.
- Add per-bot and global rate limits, queues, and retry policies.
- Use idempotency keys so retries do not accidentally send duplicate deliveries.

The main admin bot remains available for administration even if a delivery bot is offline.

### 3.3 Video indexer and catalog database

Initial indexing scope:

- Automatically index **new posts** received from configured Telegram archive channels.
- Store the archive channel ID and message ID so delivery can use Telegram's message-copy functionality.
- Capture title, source, Telegram file identifiers, size, duration, dimensions, thumbnail metadata when available, and indexed timestamp.
- Search by title/filename.
- Support source filters and catalog pagination.
- Detect duplicate posts and preserve separate parts/related entries.
- Handle supported channel-post edits and deleted-post state where practical.
- Keep an indexing checkpoint/update offset and process updates through a durable queue.

**Telegram Bot API limitation:** a bot added to an archive channel can receive eligible new channel posts, but it cannot use Bot API to browse arbitrary historical channel messages. Historical backfill therefore needs a separately agreed import method. Do not promise automatic historical indexing from Bot API alone.

Suggested video fields:

- `id`
- `title`
- `source`
- `archive_channel_id`
- `archive_message_id`
- `telegram_file_id` (private)
- `telegram_file_unique_id` (private)
- `file_size`
- `duration_seconds`
- `width`, `height`
- `thumbnail_key` / `thumbnail_url`
- `part_group_id`, `part_number`, `part_total` (when known)
- `status`
- `created_at`, `updated_at`, `indexed_at`

Do not put model names or model categories into the catalog unless that requirement is explicitly changed later.

### 3.4 Telegram search and delivery

- Users can search from the Telegram bot.
- Results show useful metadata such as title, source, duration, size, and part information.
- Selecting a result creates a delivery job.
- The assigned delivery bot sends the archive message using Telegram message-copy functionality where supported; no video download/re-upload is required for the normal delivery path.
- Enforce force-subscription, shortener verification, account status, and premium rules before delivery.
- Show clear queued, delivered, failed, and retry states.
- Keep delivery history and basic per-user request limits.

### 3.5 Public Cloudflare video catalog

**Confirmed direction:** public visibility, grid layout, bot-based video selection, and no video streaming.

Planned website features:

- Responsive grid layout.
- Search by title.
- Source filters.
- Optional filters for duration, resolution, file size, and upload date.
- Latest additions and paginated results.
- Lazy-loaded thumbnails.
- Video title and available metadata.
- A **Get Video** action that opens the Telegram bot with a selected video reference.
- Favorites and recently viewed items as later enhancements, if account/session design supports them.

Cloudflare components:

- **Workers:** serve the website and public catalog API.
- **D1:** hold the public metadata mirror and support catalog search/filter queries.
- **R2:** store thumbnail images only.
- **Node.js backend:** securely sync approved public metadata from SQLite to D1.

The website must not return private Telegram file identifiers or internal channel message references. Use opaque public video IDs or signed/validated bot start parameters.

### 3.6 Thumbnail pipeline

Thumbnails are not currently available for every catalog entry.

Plan:

1. Use an available Telegram thumbnail when present and suitable.
2. If absent, optionally generate a frame using FFmpeg in a dedicated worker that can access the video.
3. Upload the image to R2 and store its key/URL in the catalog.
4. Use a neutral placeholder when no thumbnail can be generated.
5. Add a separate, throttled backfill job for older catalog entries once a historical import method is selected.

Do not fetch or process full video files in the Cloudflare Worker. Thumbnail generation belongs in the Node.js/FFmpeg worker environment.

### 3.7 Force-subscription system

- Configure multiple required channels.
- Enable/disable each channel independently.
- Check membership before protected actions such as search or delivery, according to admin policy.
- Show join links and a recheck button.
- Support configurable messages and channel ordering.
- Handle channels where membership cannot be checked and report configuration errors clearly.
- Allow an explicit admin override for selected users if required.

### 3.8 URL-shortener verification

- Support multiple configurable shortener providers.
- Admin can enable/disable providers and set verification rules.
- Generate a verification challenge/link for a user.
- Record verification status and expiry in SQLite.
- Reuse valid verification until expiry instead of forcing unnecessary repeated checks.
- Provide clear expired/invalid/retry states.
- Keep provider secrets only in backend environment variables.
- Add rate limits and audit logs to reduce abuse.

Provider integrations and exact verification APIs will be selected during implementation.

### 3.9 Premium membership (manual verification)

- Admin-configurable plans and durations.
- User submits a membership request and payment/proof details.
- Admin reviews and approves/rejects the request manually.
- Approval creates or extends a subscription with start and expiry timestamps.
- Automatic expiry handling.
- User can view current plan and expiry.
- Admin can grant, revoke, extend, or correct a subscription.
- Premium benefits are configurable (for example, higher request limits or selected catalog features).

No payment gateway is assumed in this plan.

### 3.10 Referral and reward system

- Unique referral link/code per user.
- Attribute new users to the referring user.
- Track invited, eligible, and rewarded referrals.
- Admin-configurable reward rules and thresholds.
- Referral statistics and leaderboard.
- Reward ledger to prevent duplicate reward grants.
- Block self-referrals and detect obvious duplicate/abusive patterns.
- Admin can inspect and correct referral records with an audit trail.

The exact reward trigger and reward values remain to be decided.

### 3.11 SQLite backup and restore

Backup plan:

- Create consistent SQLite snapshots using a safe SQLite backup/snapshot procedure.
- Run integrity checks before marking a backup valid.
- Compress backups; encryption can be enabled for private backup storage.
- Upload to a private Telegram backup channel.
- Store backup metadata: timestamp, size, checksum, schema version, Telegram message reference, and status.
- Configure retention and cleanup policy.
- Alert the admin when backup creation or upload fails.

Restore plan:

1. Admin selects a known backup.
2. Download it to a staging location.
3. Verify checksum and SQLite integrity.
4. Check schema compatibility and run required migrations on a staged copy.
5. Stop or pause writes during the final controlled replacement.
6. Restore and restart services safely.
7. Run post-restore health checks and record the restore event.

A backup is not considered reliable until a restore test has succeeded.

## 4. Suggested database domains

Initial schema domains (exact tables and columns will be finalized during DB design):

| Domain | Main records |
|---|---|
| Catalog | videos, video_parts, video_sources, catalog_sync_jobs |
| Users | users, user_settings, user_blocks, user_activity |
| Bots | delivery_bots, bot_heartbeats, delivery_jobs, bot_assignments |
| Channels | archive_channels, force_channels |
| Verification | shortener_providers, verification_sessions, user_verifications |
| Premium | premium_plans, premium_requests, subscriptions |
| Referrals | referral_codes, referrals, reward_ledger |
| Backups | backup_history, restore_history |
| Operations | settings, admin_audit_logs, migrations, job_queue |

Use foreign keys, indexes for common search/filter paths, timestamps in UTC, and explicit schema migrations. Store sensitive credentials outside SQLite in environment variables or a secrets manager.

## 5. Security and operational requirements

- Admin allow-list and server-side role checks.
- Separate public, user, delivery-bot, and admin API permissions.
- Authenticated service-to-service requests; rotateable secrets.
- Validate Telegram webhook requests or use a carefully managed polling consumer.
- Never log bot tokens, shortener secrets, or private payment details.
- Rate limits for search, verification, referral actions, and delivery.
- Input validation and safe parameterized SQL.
- Durable job queue with retries, dead-letter handling, and idempotency.
- Health endpoints and structured logs with sensitive values redacted.
- Graceful shutdown and restart recovery.
- Database migrations tested before deployment.
- Monitor disk usage, backup age, queue depth, and bot health.

## 6. Proposed implementation phases

Build incrementally. Each phase must pass its acceptance checks before the next phase begins.

### Phase 0 — Repository and deployment foundation
- Confirm runtime, deployment target, environment-variable strategy, and persistent storage.
- Establish project structure, configuration validation, logging, health checks, and CI checks.
- Add documentation for local/mobile-friendly setup and deployment.

**Exit criteria:** application boots in the target environment, validates required configuration, and exposes a working health check.

### Phase 1 — SQLite foundation and central backend
- Design schema and migrations.
- Implement database access layer and transaction conventions.
- Build authenticated internal API.
- Add user identity and admin authorization primitives.

**Exit criteria:** migrations run repeatably; backend can create/read/update core records; unauthorized admin actions are rejected.

### Phase 2 — Main admin bot
- Connect the main bot to the backend.
- Implement admin authentication and system status.
- Add initial management commands and audit logging.

**Exit criteria:** only configured admins can access management actions; admin actions persist correctly.

### Phase 3 — Channel indexer and video search
- Configure archive channels and receive new channel-post updates.
- Build durable update processing and duplicate detection.
- Save video metadata and archive message references.
- Implement Telegram search and result pagination.

**Exit criteria:** a new eligible archive post is indexed once; duplicate updates do not create duplicate records; searches return the correct metadata.

### Phase 4 — Single-bot delivery path
- Implement delivery jobs and Telegram message-copy delivery.
- Add delivery status, retry rules, idempotency, and user history.

**Exit criteria:** a selected catalog entry is delivered from its archive reference and failures are visible/recoverable.

### Phase 5 — Multiple delivery bots and load balancing
- Register multiple delivery bots.
- Add heartbeats, health state, capacity settings, queue assignment, and failover.
- Add admin controls for pausing/enabling bots.

**Exit criteria:** requests are distributed across healthy bots; an unavailable bot does not permanently block queued work.

### Phase 6 — Force-subscription
- Add channel configuration and membership checks.
- Add join/recheck user flow and admin overrides if approved.

**Exit criteria:** protected actions follow the configured channel rules and membership failures are handled clearly.

### Phase 7 — URL-shortener verification
- Add provider adapter interface and selected provider integrations.
- Add verification sessions, expiry, retries, and admin configuration.

**Exit criteria:** successful verification is recorded once and remains valid only for its configured lifetime.

### Phase 8 — Premium memberships
- Add plan management, manual requests, admin review, expiry, and entitlement checks.

**Exit criteria:** approved requests activate the correct plan; rejected/expired plans do not grant premium entitlements.

### Phase 9 — Referral and rewards
- Add referral attribution, eligibility rules, reward ledger, leaderboard, and admin review.

**Exit criteria:** rewards are granted once per eligible event; self-referrals and duplicate reward attempts are rejected.

### Phase 10 — Backup and restore
- Add consistent backup snapshots, Telegram upload, retention, integrity verification, and staged restore.

**Exit criteria:** a backup can be downloaded, verified, restored in a test environment, and passes post-restore checks.

### Phase 11 — Cloudflare public catalog
- Build Worker frontend/API and D1 schema.
- Implement authenticated SQLite-to-D1 sync.
- Add R2 thumbnail storage and placeholder behavior.
- Implement grid, search, filters, pagination, and Telegram bot deep links.

**Exit criteria:** public visitors can search and browse metadata; Get Video opens the correct bot flow; no video streaming or private database fields are exposed.

### Phase 12 — Thumbnail backfill and user experience enhancements
- Add controlled thumbnail generation/backfill.
- Add favorites, recently viewed, and related-video suggestions if approved.
- Tune caching, pagination, and mobile layout.

**Exit criteria:** thumbnail jobs are throttled and recoverable; optional user features persist correctly.

### Phase 13 — Load, failure, and recovery testing
- Test concurrent search and delivery.
- Test bot outages, backend restarts, duplicate updates, queue recovery, and failed sync.
- Test database restore and secret rotation.
- Review logs, rate limits, and public API exposure.

**Exit criteria:** documented load and recovery tests pass with no data divergence between SQLite and the public catalog mirror.

## 7. Initial release priorities

Recommended first usable release:

1. SQLite + central backend.
2. Main admin bot.
3. New-post channel indexer.
4. Telegram search and single-bot delivery.
5. Multiple delivery bots and failover.
6. Force-subscription.
7. Cloudflare public catalog.
8. Backup/restore.

Then add shortener verification, premium, referrals, thumbnail backfill, and optional personalization. The phase order can be adjusted after deployment constraints are confirmed.

## 8. Decisions still required

These are intentionally left open rather than guessed:

1. **Hosting:** where the Node.js backend and SQLite persistent disk will run.
2. **Archive indexing:** which channels and which bots will be admins; how historical posts should be imported, if needed.
3. **Delivery bots:** initial number of bots and whether they run on one host or multiple hosts.
4. **Catalog access:** whether website users need Telegram login, or whether browsing is fully public and only delivery requires Telegram.
5. **Shorteners:** exact provider(s), verification API availability, and verification expiry.
6. **Premium:** plan names, durations, benefits, and how users submit payment proof.
7. **Referrals:** reward type, amount, eligibility trigger, and anti-abuse thresholds.
8. **Backup:** backup frequency, retention period, and whether encryption is required.
9. **Thumbnails:** whether to generate thumbnails from source videos when Telegram thumbnails are missing, and where FFmpeg workers will run.
10. **Historical catalog:** the approved method for importing existing archive-channel posts, since Bot API alone cannot enumerate channel history.

## 9. Definition of done

The platform is ready for its first production release when:

- Main admin bot and delivery bots use one authoritative backend/database.
- New archive posts are indexed reliably and searchable.
- Users can search and receive catalog items through Telegram.
- Website visitors can search/browse the public metadata catalog and open the Telegram bot delivery flow.
- Delivery load is distributed and failures can fail over safely.
- Force-subscription rules work as configured.
- Premium and referral records are auditable and duplicate-safe.
- Backups are integrity-checked and restore-tested.
- Public APIs expose only intended catalog fields.
- Deployment, environment variables, migrations, operations, and recovery are documented.

---

**Implementation boundary:** This document records the plan only. No source code, bot configuration, Cloudflare resources, database, or deployment has been created by adding this document.


---

## Implementation progress (updated 2026-12-11)

### Phase 0 — Repository and deployment foundation
- [x] Node.js 22 project manifest and npm scripts.
- [x] Environment-variable example and secret/database ignore rules.
- [x] Fastify server entry point, structured logging, graceful shutdown, and `GET /health`.
- [x] Setup and deployment-neutral README.
- [x] GitHub Actions workflow for syntax checks and tests.
- [ ] First CI run and deployment-provider/persistent-disk configuration.

**Status:** foundation committed; runtime/CI validation and hosting choice remain.

### Phase 1 — SQLite foundation and central backend
- [x] SQLite connection configured with WAL, foreign keys, busy timeout, and safe synchronous mode.
- [x] Versioned SQL migration runner.
- [x] Initial users, videos, delivery-bots, settings, and admin-audit schema.
- [x] Video title/source full-text search index.
- [x] Authenticated internal API for user upsert, video upsert/search, and admin summary.
- [x] Initial tests for migrations, authentication, user/video upsert, and title search.
- [ ] Execute tests in CI and fix any environment-specific failures.
- [ ] Add production-grade service identity/secret rotation and API rate limiting before connecting real bots.

**Status:** first backend/database foundation committed; not yet runtime-verified or production-ready.

### Files added
- `package.json`, `.gitignore`, `.env.example`, `README.md`
- `src/config.js`, `src/server.js`, `src/app.js`
- `src/db/index.js`, `src/db/migrations/001_initial_schema.sql`
- `tests/config.test.js`, `tests/backend.test.js`
- `.github/workflows/ci.yml`

### Current API routes
- `GET /health`
- `POST /internal/v1/users`
- `POST /internal/v1/videos`
- `GET /internal/v1/videos`
- `GET /internal/v1/admin/summary`

All internal routes require a bearer token. Do not expose this internal API directly to the public website.

### Not implemented yet
No Telegram bot, Telegram channel indexer, delivery bot, webhook/polling consumer, force-subscription, shortener integration, premium/referral workflow, backup/restore job, Cloudflare Worker/D1/R2 resource, or production deployment has been created.


### Additional foundation work
- [x] Added migration `002_platform_domains.sql` for archive channels, durable Telegram update inbox/checkpoint state, delivery jobs, force-subscription channels, shortener providers/verifications, premium plans/requests/subscriptions, referral codes/records/reward ledger, and backup/restore history.
- [x] Added grammY-based main admin bot bootstrap with owner allow-list.
- [x] Added `/start`, `/admin`, and backend-backed `/status` commands.
- [x] Added local `.env` loading and admin bot environment variables.
- [x] Added tests for admin allow-list parsing and authorization.

### Phase 2 — Main admin bot
- [x] Admin bot process bootstrap and Telegram ID allow-list.
- [x] Basic command menu and backend status query.
- [ ] Admin management commands for archive channels, delivery bots, force-subscription, premium, referrals, and backups.
- [ ] Set the real admin bot token and owner Telegram ID(s) in deployment secrets and verify polling.

**Status:** bootstrap is implemented; operational admin features and live Telegram verification remain.
