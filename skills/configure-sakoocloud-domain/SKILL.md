---
name: configure-sakoocloud-domain
description: >
  Point a domain at a SakooCloud app. Use when the user says "add a custom domain", "connect my
  domain", "www and apex", "verify the domain", "SSL/TLS certificate", "upload my own
  certificate", "certificate not issued", "DNS records", "nameservers", "manage DNS on
  SakooCloud", "CNAME", "TXT record", or "domain not working". Covers app domains, verification,
  certificates, CDN DNS records, and the usual DNS mistakes.
license: Proprietary
metadata:
  version: "0.12.1"
  homepage: "https://docs.sakoocloud.ir/ai"
---

# Configure a domain

Two separate things: attaching a domain to an app, and hosting the domain's DNS on SakooCloud. The user
can keep DNS at their current provider and only add the records SakooCloud asks for.

## Before you start

This skill needs the `sakoocloud_*` MCP tools. If they are missing, load `connect-sakoocloud`.
Resolve the app with `sakoocloud_list_apps`.

## Attach a domain to an app

1. `sakoocloud_list_domains` `{ app_id }`: see what is already attached.
2. `sakoocloud_add_domain` `{ app_id, domain }`. The response lists the DNS record(s) the user must
   create. Show them exactly as returned; do not invent targets. Add the apex and `www` as separate domains
   if both are wanted.
3. The user creates the records at their DNS provider (or in the CDN DNS zone below). Wait for DNS
   to propagate; low TTLs help.
4. `sakoocloud_verify_domain` `{ app_id, domain_id }`. The certificate (Let's Encrypt) is issued automatically
   after verification. Re-run `sakoocloud_list_domains` to read the certificate state.
5. Bring-your-own certificate: `sakoocloud_upload_cert` `{ app_id, domain_id, cert, key }`. The private key is a
   secret: ask the user to confirm they want to send it, never print or store it, and never read it from
   a committed file. Prefer the automatic certificate.
6. `sakoocloud_remove_domain` `{ app_id, domain_id }` detaches the domain; the site stops answering on it. Ask.

## CDN DNS (optional)

Standalone DNS zone creation is inactive. The user can keep DNS at their existing provider, or
manage records through CDN, including DNS-only records without proxying traffic. See
[CDN setup](https://docs.sakoocloud.ir/cdn/setup).

1. Use `sakoocloud_list_cdn_domains` to find an existing domain. If one must be added, call
   `sakoocloud_list_cdn_plans`, explain the plan and its price, and let the user choose before
   `sakoocloud_add_cdn_domain` `{ name, plan }`. Never choose or create a plan automatically.
2. Before nameserver delegation, review and copy all existing records including MX, SPF/DKIM and
   subdomains. Missing records can interrupt sites and mail. The user changes the nameservers at
   the registrar; use `sakoocloud_verify_cdn_domain` `{ domain_id }` to check activation.
3. Use `sakoocloud_list_cdn_dns_records` `{ domain_id }` and
   `sakoocloud_create_cdn_dns_record` or `sakoocloud_update_cdn_dns_record` with the full
   record fields. Set `proxied: false` for DNS-only; use `sakoocloud_set_cdn_dns_record_proxy`
   to change the proxy mode of a supported existing record. Use `sakoocloud_delete_cdn_dns_record`
   only after confirming its impact.
4. Legacy `sakoocloud_*_dns_zone` and standalone DNS record tools remain for compatibility; do
   not use them to set up a new domain.

## Typical mistakes

- CNAME on the apex (`example.com`): not allowed by DNS. Use the A/ALIAS record SakooCloud returns, and
  CNAME only for subdomains such as `www`.
- Old A or AAAA records still present next to the new one: traffic splits to the old host. Remove them.
  A stale AAAA record is the most common reason one network works and another does not.
- A CNAME next to other records on the same name (for example MX or TXT): not allowed.
- Verification pending: the record is on the wrong name (`www.example.com.example.com` when the provider
  appends the zone), has a typo, or has not propagated. Check with `dig` or `nslookup`.
- Certificate not issued: DNS does not point at SakooCloud yet, a CAA record forbids Let's Encrypt
  (add `0 issue "letsencrypt.org"` or remove the CAA), or a CDN/proxy in front of the domain intercepts
  the validation request. Fix DNS, then verify again; do not delete and re-add the domain repeatedly.
- Changed nameservers but the zone is not verified: the registrar still serves the old ones.
- Redirecting `www` to the apex (or the reverse) needs both names attached as domains.

## Rules

- Read before writing: list or get the resource before changing it.
- Ids come from list/get tools, never guessed. Resolve a name the user gives you by listing first.
- Show cost and impact before any write. Ask for explicit approval before deploys, deletes, resizes, public-access changes and TLS changes.
- Never put tokens, passwords or connection strings in prompts, files, logs or commits.
- Do not retry an ambiguous write (timeout, 5xx, dropped connection). Re-read the resource to see what happened first.
- Reply in the user's language. When they write Persian, answer in Persian; tool errors include `message_fa`.
