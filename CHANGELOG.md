# Changelog

## 0.10.0 — 2026-12-01

SakooCloud moved to pay-as-you-go on 2026-12-01: fixed plans and add-ons are retired, replaced by
feature packages (`fp-start`, `fp-dev`, `fp-pro`, `fp-business`) plus hourly CPU / RAM / disk /
backup charges from the wallet. Requires `@sakoocloud/sdk` ^0.8.0 (published to npm first).

### Added (all read-only)
- Prices and sizes: `sakoocloud_get_priced_tiers`, `sakoocloud_get_public_tiers`,
  `sakoocloud_estimate_price` (also prices a resize via `resize_resource_id`),
  `sakoocloud_estimate_public_price`.
- Package and wallet: `sakoocloud_get_plan_status`, `sakoocloud_preview_plan_change`,
  `sakoocloud_preview_plan_downgrade`, `sakoocloud_get_wallet_forecast`,
  `sakoocloud_get_wallet_spend`, `sakoocloud_get_budget`.
- Backups cost: `sakoocloud_get_account_backup_usage`, `sakoocloud_get_backup_usage`,
  `sakoocloud_list_account_backups`, `sakoocloud_list_backup_schedules`.
- `sakoocloud_create_database` accepts `backup_schedule` and `backup_retention_days`.
- Public price lists and quota reads run without a confirmation prompt; tools that disclose the
  wallet balance ask first, like `get_wallet`.

### Changed
- Sizes: `cpu_limit` / `memory_limit` take any size as a pair (rounded up to the next step).
  Descriptions no longer say off-tier sizes are rejected.
- `sakoocloud_get_plans` describes the feature packages; `get_usage` describes the account quota;
  `get_tiers` points to `get_priced_tiers`.
- The skill (`skills/sakoocloud/SKILL.md`) and README describe pay-as-you-go. Purchases, package
  switches, top-ups and budget changes stay out of the tool set — the user does them in the
  dashboard.
- `pnpm-lock.yaml` resolves `@sakoocloud/sdk` from npm again (it pointed at a local `file:` link).

### Removed
- `sakoocloud_get_addons`: add-ons are retired, nothing is for sale. `get_my_addons` stays as
  purchase history.
