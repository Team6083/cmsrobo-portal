// The shape of config.json and its checks. Shared by the app (at start-up)
// and scripts/write-config.mjs (at build time), so both accept the same file.
// No imports: Node runs this file directly in write-config.mjs.

/** The kinds of home-page widget, each showing one team system's data. */
export const WIDGET_TYPES = ["procurement-hub"] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** A home-page widget that reads one of `apis` and links into that system's web app. */
export type WidgetConfig = {
  type: WidgetType;
  /** The key in `apis` the widget calls. */
  api: string;
  /** The system's web app, which the widget links to. */
  url: string;
};

export type AppConfig = {
  /** Every API the app calls, keyed by service name. */
  apis: Record<string, { baseUrl: string }>;
  oidc: { authority: string; clientId: string; scope: string };
  /** The organization's display name, shown in the header, footer and title. */
  orgName?: string;
  /** Widgets above the services, in order. */
  widgets: WidgetConfig[];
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

function widgetIssues(widget: unknown, path: string, apiNames: Set<string>): string[] {
  if (!isRecord(widget)) return [`${path} is not an object`];
  const issues: string[] = [];
  if (!WIDGET_TYPES.includes(widget.type as WidgetType)) {
    issues.push(`${path}.type must be one of ${WIDGET_TYPES.join(", ")}`);
  }
  if (typeof widget.api !== "string" || !apiNames.has(widget.api)) {
    issues.push(`${path}.api must be the name of one of the apis`);
  }
  if (!isWebUrl(widget.url)) issues.push(`${path}.url must be an http or https URL`);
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

  if (raw.widgets !== undefined) {
    if (!Array.isArray(raw.widgets)) {
      issues.push("widgets must be an array");
    } else {
      const apiNames = new Set(isRecord(raw.apis) ? Object.keys(raw.apis) : []);
      raw.widgets.forEach((widget, i) =>
        issues.push(...widgetIssues(widget, `widgets[${i}]`, apiNames)),
      );
    }
  }

  return issues;
}

/** The config with defaults filled in; call only when configIssues found nothing. */
export function normalizeConfig(raw: unknown): AppConfig {
  const config = raw as Omit<AppConfig, "widgets"> & Partial<Pick<AppConfig, "widgets">>;
  return { ...config, widgets: config.widgets ?? [] };
}
