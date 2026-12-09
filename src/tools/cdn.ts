import { z } from "zod";
import { defineTool, domainName, pageNumber, resourceId } from "./shared.js";
import type { ToolDefinition } from "./shared.js";

const domain = { domain_id: resourceId };
const perPage = z.number().int().min(1).max(100).optional();
const search = z.string().max(150).optional();
const isoTimestamp = z.string().datetime();

const planSlug = z.enum(["basic", "growth", "pro", "enterprise"]);
const reportPeriod = z.enum(["5m", "1h", "3h", "6h", "12h", "24h", "7d", "30d"]);
const reportRange = {
  period: reportPeriod.optional(),
  since: isoTimestamp.optional(),
  until: isoTimestamp.optional(),
};
const securityPage = { ...domain, page: pageNumber, per_page: perPage, q: search };

const dnsTtl = z.union([
  z.literal(120), z.literal(180), z.literal(300), z.literal(600), z.literal(900), z.literal(1800), z.literal(3600),
  z.literal(7200), z.literal(18000), z.literal(43200), z.literal(86400), z.literal(172800), z.literal(432000),
]);
const dnsPort = z.number().int().min(1).max(65535);
const dnsAddress = z.object({
  ip: z.string().min(1).max(45),
  weight: z.number().int().min(0).max(1000).optional(),
  country: z.string().length(2).optional(),
  port: dnsPort.optional(),
}).strict();
const dnsHostValue = z.object({
  host: z.string().min(1).max(253),
  priority: z.number().int().min(0).max(65535),
  weight: z.number().int().min(0).max(65535).optional(),
  port: dnsPort.optional(),
}).strict();
const dnsCaaValue = z.object({ tag: z.enum(["issue", "issuewild", "iodef"]), value: z.string().min(1).max(255) }).strict();
const dnsTlsaValue = z.object({
  usage: z.string().min(1).max(10),
  selector: z.string().min(1).max(10),
  matching_type: z.string().min(1).max(10),
  certificate: z.string().min(1).max(4096),
}).strict();
const dnsRecordFields = {
  type: z.enum(["A", "AAAA", "CNAME", "ANAME", "TXT", "MX", "NS", "SRV", "CAA", "PTR", "TLSA"]),
  name: z.string().min(1).max(253),
  value: z.union([z.string().min(1).max(4096), z.array(dnsAddress).min(1).max(20), dnsHostValue, dnsCaaValue, dnsTlsaValue])
    .describe("A/AAAA: a list of {ip, weight?, country?, port?} or a string; CNAME/ANAME/NS/PTR/TXT: a string; MX/SRV: {host, priority, weight?, port?}; CAA: {tag, value}; TLSA: {usage, selector, matching_type, certificate}"),
  ttl: dnsTtl,
  proxied: z.boolean(),
  host_header: z.enum(["source", "dest"]).optional().describe("CNAME/ANAME only"),
  port: dnsPort.nullable().optional().describe("CNAME/ANAME only; null clears it"),
  upstream_protocol: z.enum(["default", "auto", "http", "https"]).optional().describe("Proxied A, AAAA, CNAME and ANAME only"),
  load_balancing: z.object({
    response: z.enum(["single", "multi"]),
    order: z.enum(["none", "round_robin", "weighted"]),
    geo: z.enum(["none", "auto", "country"]),
  }).optional().describe("A/AAAA only"),
};

function toDnsRecordInput(args: z.infer<z.ZodObject<typeof dnsRecordFields>>) {
  const value = args.value;
  const wire = typeof value === "object" && !Array.isArray(value) && "matching_type" in value
    ? { usage: value.usage, selector: value.selector, matchingType: value.matching_type, certificate: value.certificate }
    : value;
  return {
    type: args.type,
    name: args.name,
    value: wire,
    ttl: args.ttl,
    proxied: args.proxied,
    hostHeader: args.host_header,
    port: args.port,
    upstreamProtocol: args.upstream_protocol,
    loadBalancing: args.load_balancing,
  };
}

const cacheTtl = z.enum([
  "0s", "1s", "2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s", "10s", "30s",
  "1m", "3m", "5m", "10m", "30m", "45m", "1h", "3h", "5h", "10h", "12h", "24h",
  "3d", "7d", "10d", "15d", "30d",
]);
const browserCacheTtl = z.union([z.literal("default"), cacheTtl]);

const listCdnPlans = defineTool(
  "sakoocloud_list_cdn_plans",
  "List the CDN plans with their net hourly prices and the VAT label",
  {},
  async (client) => client.cdn.listPlans(),
);

const listCdnDomains = defineTool(
  "sakoocloud_list_cdn_domains",
  "List the account's CDN domains, optionally searching by name",
  { page: pageNumber, per_page: perPage, q: search },
  async (client, { page, per_page, q }) => client.cdn.listDomains({ page, perPage: per_page, q }),
);

const getCdnDomain = defineTool(
  "sakoocloud_get_cdn_domain",
  "Get a CDN domain with its status, plan and the nameservers it must point to",
  domain,
  async (client, { domain_id }) => client.cdn.getDomain(domain_id),
);

const addCdnDomain = defineTool(
  "sakoocloud_add_cdn_domain",
  "Add a domain to the CDN on a plan. The plan is billed hourly once the domain is active; check sakoocloud_list_cdn_plans for prices first",
  { name: domainName, plan: planSlug },
  async (client, { name, plan }) => client.cdn.createDomain({ name, plan }),
);

const verifyCdnDomain = defineTool(
  "sakoocloud_verify_cdn_domain",
  "Check a CDN domain's nameservers now and activate it when they point to the CDN",
  domain,
  async (client, { domain_id }) => client.cdn.verifyDomain(domain_id),
);

const deleteCdnDomain = defineTool(
  "sakoocloud_delete_cdn_domain",
  "Delete a CDN domain with its DNS records and settings (DESTRUCTIVE — the domain stops being served through the CDN)",
  domain,
  async (client, { domain_id }) => {
    await client.cdn.deleteDomain(domain_id);
    return { success: true };
  },
);

const purgeCdnCache = defineTool(
  "sakoocloud_purge_cdn_cache",
  "Purge a CDN domain's cache: the whole cache, or only the given URLs (1 to 50). Purges are rate limited",
  { ...domain, urls: z.array(z.string().url().max(2048)).min(1).max(50).optional() },
  async (client, { domain_id, urls }) => {
    await client.cdn.purgeCache(domain_id, urls ? { urls } : {});
    return { success: true };
  },
);

const getCdnMetrics = defineTool(
  "sakoocloud_get_cdn_metrics",
  "Get traffic and visitor metrics of a CDN domain plus its settled daily overages of the last 30 days",
  { ...domain, range: z.enum(["3h", "6h", "12h", "24h", "7d", "30d"]).optional() },
  async (client, { domain_id, range }) => client.cdn.getDomainMetrics(domain_id, { range }),
);

const listCdnDnsRecords = defineTool(
  "sakoocloud_list_cdn_dns_records",
  "List the DNS records of a CDN domain's zone",
  domain,
  async (client, { domain_id }) => client.cdn.dns.listRecords(domain_id),
);

const createCdnDnsRecord = defineTool(
  "sakoocloud_create_cdn_dns_record",
  "Create a DNS record in a CDN domain's zone",
  { ...domain, ...dnsRecordFields },
  async (client, { domain_id, ...record }) => client.cdn.dns.createRecord(domain_id, toDnsRecordInput(record)),
);

const updateCdnDnsRecord = defineTool(
  "sakoocloud_update_cdn_dns_record",
  "Replace a DNS record of a CDN domain's zone: send the complete record, optional fields left out keep their current value",
  { ...domain, record_id: resourceId, ...dnsRecordFields },
  async (client, { domain_id, record_id, ...record }) => client.cdn.dns.updateRecord(domain_id, record_id, toDnsRecordInput(record)),
);

const deleteCdnDnsRecord = defineTool(
  "sakoocloud_delete_cdn_dns_record",
  "Delete a DNS record from a CDN domain's zone (DESTRUCTIVE — the name stops resolving)",
  { ...domain, record_id: resourceId },
  async (client, { domain_id, record_id }) => {
    await client.cdn.dns.deleteRecord(domain_id, record_id);
    return { success: true };
  },
);

const setCdnDnsRecordProxy = defineTool(
  "sakoocloud_set_cdn_dns_record_proxy",
  "Turn the CDN proxy on or off for one DNS record (only A, AAAA, CNAME and ANAME records can be proxied)",
  { ...domain, record_id: resourceId, proxied: z.boolean() },
  async (client, { domain_id, record_id, proxied }) => client.cdn.dns.setRecordProxy(domain_id, record_id, { proxied }),
);

const getCdnSsl = defineTool(
  "sakoocloud_get_cdn_ssl",
  "Get a CDN domain's HTTPS settings: certificate state, HSTS, minimum TLS version and HTTP/3",
  domain,
  async (client, { domain_id }) => client.cdn.ssl.get(domain_id),
);

const updateCdnSsl = defineTool(
  "sakoocloud_update_cdn_ssl",
  "Change a CDN domain's HTTPS settings. HSTS preload and subdomains need their confirm_* flags set to true",
  {
    ...domain,
    https: z.boolean().optional(),
    certificate_id: z.string().min(1).max(100).optional().describe('A certificate id, or "managed" for the platform certificate'),
    edge_redirect: z.boolean().optional(),
    hsts: z.object({
      enabled: z.boolean().optional(),
      max_age: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(12), z.literal(24)]).optional()
        .describe("Months"),
      subdomains: z.boolean().optional(),
      preload: z.boolean().optional(),
    }).strict().optional(),
    min_tls: z.enum(["default", "1.0", "1.1", "1.2", "1.3"]).optional(),
    http3: z.boolean().optional(),
    replace_http: z.boolean().optional(),
    key_type: z.enum(["ec", "rsa"]).optional(),
    ja3_fingerprint: z.boolean().optional(),
    confirm_preload: z.boolean().optional(),
    confirm_subdomains: z.boolean().optional(),
    confirm_hsts_lockout: z.boolean().optional(),
  },
  async (client, args) =>
    client.cdn.ssl.update(args.domain_id, {
      https: args.https,
      certificateId: args.certificate_id,
      edgeRedirect: args.edge_redirect,
      hsts: args.hsts && {
        enabled: args.hsts.enabled,
        maxAge: args.hsts.max_age,
        subdomains: args.hsts.subdomains,
        preload: args.hsts.preload,
      },
      minTls: args.min_tls,
      http3: args.http3,
      replaceHttp: args.replace_http,
      keyType: args.key_type,
      ja3Fingerprint: args.ja3_fingerprint,
      confirmPreload: args.confirm_preload,
      confirmSubdomains: args.confirm_subdomains,
      confirmHstsLockout: args.confirm_hsts_lockout,
    }),
);

const listCdnSslOrders = defineTool(
  "sakoocloud_list_cdn_ssl_orders",
  "List a CDN domain's managed certificate orders, newest first, with whether the newest can be retried",
  domain,
  async (client, { domain_id }) => client.cdn.ssl.listOrders(domain_id),
);

const retryCdnSslOrder = defineTool(
  "sakoocloud_retry_cdn_ssl_order",
  "Retry a CDN domain's failed managed certificate order",
  domain,
  async (client, { domain_id }) => {
    await client.cdn.ssl.retryOrder(domain_id);
    return { success: true };
  },
);

const getCdnCaching = defineTool(
  "sakoocloud_get_cdn_caching",
  "Get a CDN domain's caching settings",
  domain,
  async (client, { domain_id }) => client.cdn.caching.get(domain_id),
);

const updateCdnCaching = defineTool(
  "sakoocloud_update_cdn_caching",
  "Change a CDN domain's caching settings; fields left out keep their current value",
  {
    ...domain,
    developer_mode: z.boolean().optional(),
    always_online: z.boolean().optional(),
    max_size_bytes: z.number().int().min(0).max(2_147_483_648).optional(),
    mode: z.enum(["off", "uri", "query_string"]).optional(),
    success_ttl: cacheTtl.optional(),
    error_ttl: cacheTtl.optional(),
    browser_ttl: browserCacheTtl.optional(),
    ignore_set_cookie: z.boolean().optional(),
    cookie_keys: z.string().max(1024).optional(),
    include_query_args: z.boolean().optional(),
    query_keys: z.string().max(1024).optional(),
  },
  async (client, args) =>
    client.cdn.caching.update(args.domain_id, {
      developerMode: args.developer_mode,
      alwaysOnline: args.always_online,
      maxSizeBytes: args.max_size_bytes,
      mode: args.mode,
      successTtl: args.success_ttl,
      errorTtl: args.error_ttl,
      browserTtl: args.browser_ttl,
      ignoreSetCookie: args.ignore_set_cookie,
      cookieKeys: args.cookie_keys,
      includeQueryArgs: args.include_query_args,
      queryKeys: args.query_keys,
    }),
);

const getCdnFirewallSettings = defineTool(
  "sakoocloud_get_cdn_firewall_settings",
  "Get a CDN domain's firewall settings (default action and bypass)",
  domain,
  async (client, { domain_id }) => client.cdn.firewall.getSettings(domain_id),
);

const listCdnFirewallRules = defineTool(
  "sakoocloud_list_cdn_firewall_rules",
  "List a CDN domain's firewall rules, optionally searching",
  securityPage,
  async (client, { domain_id, page, per_page, q }) => client.cdn.firewall.listRules(domain_id, { page, perPage: per_page, q }),
);

const getCdnWafSettings = defineTool(
  "sakoocloud_get_cdn_waf_settings",
  "Get a CDN domain's web application firewall (WAF) settings",
  domain,
  async (client, { domain_id }) => client.cdn.waf.getSettings(domain_id),
);

const listCdnWafRules = defineTool(
  "sakoocloud_list_cdn_waf_rules",
  "List a CDN domain's WAF rules, optionally searching",
  securityPage,
  async (client, { domain_id, page, per_page, q }) => client.cdn.waf.listRules(domain_id, { page, perPage: per_page, q }),
);

const getCdnDdosSettings = defineTool(
  "sakoocloud_get_cdn_ddos_settings",
  "Get a CDN domain's DDoS protection settings",
  domain,
  async (client, { domain_id }) => client.cdn.ddos.getSettings(domain_id),
);

const getCdnRateLimitSettings = defineTool(
  "sakoocloud_get_cdn_rate_limit_settings",
  "Get a CDN domain's rate limit settings",
  domain,
  async (client, { domain_id }) => client.cdn.rateLimit.getSettings(domain_id),
);

const getCdnTrafficReport = defineTool(
  "sakoocloud_get_cdn_traffic_report",
  "Get a CDN domain's traffic and request totals with charts for a period, optionally for one subdomain",
  { ...domain, ...reportRange, subdomain: z.string().min(1).max(253).optional() },
  async (client, { domain_id, period, since, until, subdomain }) =>
    client.cdn.reports.getTrafficReport(domain_id, { period, since, until, subdomain }),
);

const getCdnStatusReport = defineTool(
  "sakoocloud_get_cdn_status_report",
  "Get a CDN domain's response status code counts (2xx to 5xx) with a chart for a period",
  { ...domain, ...reportRange },
  async (client, { domain_id, period, since, until }) => client.cdn.reports.getStatusReport(domain_id, { period, since, until }),
);

const getCdnErrorLogs = defineTool(
  "sakoocloud_get_cdn_error_logs",
  "Get a CDN domain's origin error logs (failing requests and their upstream addresses) for a period",
  { ...domain, ...reportRange },
  async (client, { domain_id, period, since, until }) => client.cdn.reports.getErrorLogs(domain_id, { period, since, until }),
);

const runCdnTroubleshoot = defineTool(
  "sakoocloud_run_cdn_troubleshoot",
  "Run the automatic setup checks of a CDN domain now (DNS records, HTTPS redirection, certificate, expiry). Rate limited",
  domain,
  async (client, { domain_id }) => client.cdn.troubleshoots.create(domain_id),
);

const getCdnTroubleshoot = defineTool(
  "sakoocloud_get_cdn_troubleshoot",
  "Get the latest setup check run of a CDN domain, or null when none has run",
  domain,
  async (client, { domain_id }) => ({ troubleshoot: await client.cdn.troubleshoots.latest(domain_id) }),
);

export const cdnTools: ToolDefinition[] = [
  listCdnPlans,
  listCdnDomains,
  getCdnDomain,
  addCdnDomain,
  verifyCdnDomain,
  deleteCdnDomain,
  purgeCdnCache,
  getCdnMetrics,
  listCdnDnsRecords,
  createCdnDnsRecord,
  updateCdnDnsRecord,
  deleteCdnDnsRecord,
  setCdnDnsRecordProxy,
  getCdnSsl,
  updateCdnSsl,
  listCdnSslOrders,
  retryCdnSslOrder,
  getCdnCaching,
  updateCdnCaching,
  getCdnFirewallSettings,
  listCdnFirewallRules,
  getCdnWafSettings,
  listCdnWafRules,
  getCdnDdosSettings,
  getCdnRateLimitSettings,
  getCdnTrafficReport,
  getCdnStatusReport,
  getCdnErrorLogs,
  runCdnTroubleshoot,
  getCdnTroubleshoot,
];
