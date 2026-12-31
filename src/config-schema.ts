// The shape of config.json and its checks. Shared by the app (at start-up)
// and scripts/write-config.mjs (at build time), so both accept the same file.
// No imports: Node runs this file directly in write-config.mjs.

/** The kinds of home-page widget, each showing one team system's data. */
export const WIDGET_TYPES = ["procurement-hub", "work-orders"] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** A home-page widget that reads one of `apis` and links into that system's web app. */
export type WidgetConfig = {
  type: WidgetType;
  /** The key in `apis` the widget calls. */
  api: string;
  /** The system's web app, which the widget links to. */
  url: string;
};

/** The kinds of system the portal's search can ask besides itself. */
export const SEARCH_SOURCE_TYPES = ["partbook", "procurement-hub", "scrollback", "wikijs"] as const;
export type SearchSourceType = (typeof SEARCH_SOURCE_TYPES)[number];

/** Asked through the portal's own API unless `api` names another. */
const PORTAL_API_TYPES: readonly unknown[] = ["wikijs"] satisfies SearchSourceType[];

/** A system the search asks, linking what it finds into that system's web app. */
export type SearchSourceConfig = {
  type: SearchSourceType;
  /** The key in `apis` the search calls; without it, the portal's own API. */
  api?: string;
  /** The system's web app, which the results link to. */
  url: string;
  /** Tells two sources of one type apart, e.g. a Slack workspace's name. */
  name?: string;
};

export type AppConfig = {
  /** Every API the app calls, keyed by service name. */
  apis: Record<string, { baseUrl: string }>;
  oidc: { authority: string; clientId: string; scope: string };
  /** The organization's display name, shown in the header, footer and title. */
  orgName?: string;
  /** Widgets above the services, in order. */
  widgets: WidgetConfig[];
  /** The systems the search asks for signed-in users, in the order their results show. */
  search: SearchSourceConfig[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Only http(s) links, so a config can't smuggle in javascript: URLs. */
function isWebUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

/** Home page content that config.json used to hold; it now comes from the content API. */
export const MOVED_TO_CONTENT_API = ["services", "categories", "news"] as const;

/** What widgets and search sources share: a known type, one of the apis, and a web app to link to. */
function integrationIssues(entry: unknown, path: string, types: readonly string[], apiNames: Set<string>): string[] {
  if (!isRecord(entry)) return [`${path} is not an object`];
  const issues: string[] = [];
  if (!types.includes(entry.type as string)) {
    issues.push(`${path}.type must be one of ${types.join(", ")}`);
  }
  const usesPortalApi = entry.api === undefined && PORTAL_API_TYPES.includes(entry.type);
  if (!usesPortalApi && (typeof entry.api !== "string" || !apiNames.has(entry.api))) {
    issues.push(`${path}.api must be the name of one of the apis`);
  }
  if (!isWebUrl(entry.url)) issues.push(`${path}.url must be an http or https URL`);
  if (entry.name !== undefined && !isNonEmptyString(entry.name)) {
    issues.push(`${path}.name must be a non-empty string when set`);
  }
  return issues;
}

/** Every problem in config.json, so they can be fixed in one pass; empty when valid. */
export function configIssues(raw: unknown): string[] {
  if (!isRecord(raw)) return ["config.json is not a JSON object"];
  const issues: string[] = [];

  if ("apiBaseUrl" in raw) issues.push("apiBaseUrl is not used; list APIs under apis");
  if (!isRecord(raw.apis)) {
    issues.push("apis is missing");
  } else {
    for (const [name, api] of Object.entries(raw.apis)) {
      if (!isRecord(api) || !isNonEmptyString(api.baseUrl)) {
        issues.push(`apis.${name}.baseUrl is missing or empty`);
      }
    }
  }

  if (!isRecord(raw.oidc)) {
    issues.push("oidc is missing");
  } else {
    for (const key of ["authority", "clientId", "scope"]) {
      if (!isNonEmptyString(raw.oidc[key])) issues.push(`oidc.${key} is missing or empty`);
    }
  }

  if (raw.orgName !== undefined && !isNonEmptyString(raw.orgName)) {
    issues.push("orgName must be a non-empty string when set");
  }

  for (const key of MOVED_TO_CONTENT_API) {
    if (key in raw) {
      issues.push(`${key} is no longer read from config.json; manage it on the portal's admin page`);
    }
  }

  const apiNames = new Set(isRecord(raw.apis) ? Object.keys(raw.apis) : []);
  for (const [key, types] of [
    ["widgets", WIDGET_TYPES],
    ["search", SEARCH_SOURCE_TYPES],
  ] as const) {
    const entries = raw[key];
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) {
      issues.push(`${key} must be an array`);
      continue;
    }
    entries.forEach((entry, i) => issues.push(...integrationIssues(entry, `${key}[${i}]`, types, apiNames)));
  }

  return issues;
}

/** The config with defaults filled in; call only when configIssues found nothing. */
export function normalizeConfig(raw: unknown): AppConfig {
  const config = raw as Omit<AppConfig, "widgets" | "search"> & Partial<Pick<AppConfig, "widgets" | "search">>;
  return { ...config, widgets: config.widgets ?? [], search: config.search ?? [] };
}
