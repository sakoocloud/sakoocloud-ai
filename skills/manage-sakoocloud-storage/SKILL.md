---
name: manage-sakoocloud-storage
description: >
  Manage SakooCloud storage. Use when the user says "create a bucket", "S3 storage", "object
  storage", "bucket policy", "public bucket", "CORS", "versioning", "lifecycle rule", "access keys",
  "list or delete objects", "container registry", "cr.sakoocloud.ir", "push a Docker image",
  "persistent disk", "volume", "disk backup", "restore a disk", or asks what storage costs.
  Covers S3 buckets, the container registry, persistent disks and disk backups.
license: Proprietary
metadata:
  version: "0.11.0"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Manage SakooCloud storage

Three products: S3-compatible buckets, a private container registry, and persistent disks for apps.
All are billed hourly on the reserved size; every size is paid, and VAT is added on top.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.

## Buckets

1. Regions and price: `sakoocloud_list_storage_regions`, then `sakoocloud_get_storage_pricing`.
   Show the price for the chosen size as returned; never quote from memory.
2. `sakoocloud_create_bucket` `{ project_id, name, sizeGb, region?, isPublic?, objectLockEnabled? }`.
   `name` is 3-63 lowercase letters, digits and hyphens; `sizeGb` goes up to 1024 GB. Ask before
   `isPublic: true` (anyone can read every object) and before object lock (it cannot be undone).
3. List and inspect: `sakoocloud_list_buckets`, `sakoocloud_list_all_buckets`, `sakoocloud_get_bucket`
   `{ bucket_id }`.
4. Resize or toggle public read: `sakoocloud_update_bucket` `{ bucket_id, sizeGb?, isPublic? }`.
   Bucket size can only grow. Estimate first, ask, then apply.
5. `sakoocloud_delete_bucket` `{ bucket_id }` removes the bucket and every object in it.

### Access keys and credentials

The agent can list and delete keys, not create them. `sakoocloud_list_bucket_keys` `{ bucket_id }`
returns id, name and permissions only. `sakoocloud_delete_bucket_key` `{ bucket_id, key_id }` stops that
key working immediately; anything using it breaks, so ask. Creating or rotating keys is done by the user in the
dashboard or with the CLI, which shows the secret once. Never ask the user to paste a key.

### Policy

`sakoocloud_get_bucket_policy` `{ bucket_id }` (empty when none), `sakoocloud_set_bucket_policy`
`{ bucket_id, policy }` (a JSON policy document), `sakoocloud_delete_bucket_policy` `{ bucket_id }`.
Read the current policy and show a diff of what changes before setting it. A policy that grants
access to everyone makes the data public; ask first.

### Objects

- `sakoocloud_list_bucket_objects` `{ bucket_id, prefix?, delimiter?, token? }` (use `delimiter: "/"`
  for folders, `token` for the next page).
- `sakoocloud_get_bucket_object_download_url` `{ bucket_id, key }` returns a temporary link.
- `sakoocloud_create_bucket_folder` `{ bucket_id, name, prefix? }`.
- `sakoocloud_delete_bucket_object` `{ bucket_id, key }` is permanent (unless versioning is on).
- The agent has no tool to upload object bytes. The user uploads with an S3 client (`aws s3`,
  `rclone`) using keys from the dashboard, or from the console.

### CORS, versioning, lifecycle

`sakoocloud_get_bucket_cors` / `sakoocloud_put_bucket_cors` `{ bucket_id, rules }` /
`sakoocloud_delete_bucket_cors`; `sakoocloud_get_bucket_versioning` / `sakoocloud_put_bucket_versioning`;
`sakoocloud_get_bucket_lifecycle` / `sakoocloud_put_bucket_lifecycle` `{ bucket_id, rules }` /
`sakoocloud_delete_bucket_lifecycle`. CORS rules take `allowedOrigins`, `allowedMethods`,
`allowedHeaders?`, `exposeHeaders?`, `maxAgeSeconds?`. Avoid `"*"` origins on buckets with private
data. Lifecycle expiration deletes objects permanently; show the rule and prefix and ask.
Versioned objects keep costing space until a `noncurrentDays` rule removes them.

## Container registry (cr.sakoocloud.ir)

1. Price: `sakoocloud_get_registry_pricing`. There is no free storage.
2. `sakoocloud_create_registry` `{ project_id, name, sizeGb, isPublic? }`;
   `sakoocloud_list_registries`, `sakoocloud_get_registry` `{ registry_id }`,
   `sakoocloud_update_registry` `{ registry_id, sizeGb?, isPublic? }`,
   `sakoocloud_list_registry_repositories` `{ registry_id }` (images and tags).
3. Credentials come from the dashboard or CLI; `docker login` and `docker push` are run by the user.
4. Deploy from it with `deploy-to-sakoocloud` (`source_type: "image"`); a private registry needs a
   registry-type secret on the app.
5. `sakoocloud_delete_registry` removes all images; ask.

## Persistent disks

1. `sakoocloud_create_disk` `{ project_id, name, size_gb, mount_path? }` (mount path defaults to
   `/data`, must start with `/`). Estimate first with `sakoocloud_estimate_price` (`disk_gb`).
2. `sakoocloud_attach_disk` `{ disk_id, app_id, mount_path? }`: one disk per app, and it redeploys the
   app. `sakoocloud_detach_disk` `{ disk_id }` also redeploys. Say so and ask.
3. `sakoocloud_update_disk` `{ disk_id, size_gb?, mount_path? }`: grow only, never shrink.
4. Backups: `sakoocloud_create_disk_backup` `{ disk_id }`, `sakoocloud_list_disk_backups`,
   `sakoocloud_get_disk_backup_download_url`. Restore is two steps: `sakoocloud_presign_disk_backup_restore`
   `{ disk_id, filename, size_bytes }`, the user uploads the tarball to the returned URL, then
   `sakoocloud_restore_disk_backup` `{ disk_id, upload_key }`. The disk must be detached and ready, and
   restore overwrites its contents.
5. `sakoocloud_delete_disk` and `sakoocloud_delete_disk_backup` are permanent.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
