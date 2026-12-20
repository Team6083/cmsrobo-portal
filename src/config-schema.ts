// The shape of config.json and its checks. Shared by the app (at start-up)
// and scripts/write-config.mjs (at build time), so both accept the same file.
// No imports: Node runs this file directly in write-config.mjs.

/** The icons a service may name in config.json. */
export const SERVICE_ICONS = [
  "archive",
  "book",
  "chart",
  "clock",
  "folder",
  "key",
  "link",
  "mail",
  "message",
  "printer",
  "scan",
  "tag",
] as const;
export type ServiceIcon = (typeof SERVICE_ICONS)[number];

/** Text in one language, or keyed by locale (`en`, `zh-TW`); `en` is the fallback. */
export type LocalizedText = string | Record<string, string>;

/** A link on the home page. */
export type ServiceConfig = {
  url: string;
  name: LocalizedText;
  description?: LocalizedText;
  /** Who may use it or how to get access. */
  note?: LocalizedText;
  icon?: ServiceIcon;
  /** Shown with a badge while it is still being tested. */
  beta?: boolean;
  /** The `id` of the category it is listed under. */
  category?: string;
};

/** A heading the home page groups services under. */
export type CategoryConfig = {
  id: string;
  name: LocalizedText;
};

/** A short notice for the top of the home page. */
export type NewsConfig = {
  text: LocalizedText;
  /** When it was posted, as YYYY-MM-DD; the newest one is shown. */
  date: string;
  url?: string;
};

/** The kinds of home-page widget, each showing one team system's data. */
export const WIDGET_TYPES = ["procurement-hub"] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/** A home-page widget that reads one of `apis` and links into that system. */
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
  /** The home page's links, in order. */
  services: ServiceConfig[];
  /** The headings services are grouped under, in order. */
  categories: CategoryConfig[];
  /** Notices; the home page shows the newest. */
  news: NewsConfig[];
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

function localizedTextIssue(value: unknown, path: string): string | undefined {
  if (isNonEmptyString(value)) return undefined;
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length > 0 && entries.every(([, text]) => isNonEmptyString(text))) {
      return undefined;
    }
  }
  return `${path} must be a non-empty string or an object of non-empty strings keyed by locale`;
}

function serviceIssues(service: unknown, path: string, categoryIds: Set<string>): string[] {
  if (!isRecord(service)) return [`${path} is not an object`];
  const issues: string[] = [];
  if (!isWebUrl(service.url)) issues.push(`${path}.url must be an http or https URL`);
  const nameIssue = localizedTextIssue(service.name, `${path}.name`);
  if (nameIssue) issues.push(nameIssue);
  for (const key of ["description", "note"] as const) {
    if (service[key] === undefined) continue;
    const issue = localizedTextIssue(service[key], `${path}.${key}`);
    if (issue) issues.push(issue);
  }
  if (service.icon !== undefined && !SERVICE_ICONS.includes(service.icon as ServiceIcon)) {
    issues.push(`${path}.icon must be one of ${SERVICE_ICONS.join(", ")}`);
  }
  if (service.beta !== undefined && typeof service.beta !== "boolean") {
    issues.push(`${path}.beta must be true or false`);
  }
  if (
    service.category !== undefined &&
    (typeof service.category !== "string" || !categoryIds.has(service.category))
  ) {
    issues.push(`${path}.category must be the id of one of the categories`);
  }
  return issues;
}

/** Every problem in the categories, and the ids of the valid ones. */
function categoryIssues(raw: unknown): { issues: string[]; ids: Set<string> } {
  const ids = new Set<string>();
  if (raw === undefined) return { issues: [], ids };
  if (!Array.isArray(raw)) return { issues: ["categories must be an array"], ids };
  const issues: string[] = [];
  raw.forEach((category: unknown, i) => {
    const path = `categories[${i}]`;
    if (!isRecord(category)) {
      issues.push(`${path} is not an object`);
      return;
    }
    if (!isNonEmptyString(category.id)) {
      issues.push(`${path}.id is missing or empty`);
    } else if (ids.has(category.id)) {
      issues.push(`${path}.id "${category.id}" is used by another category`);
    } else {
      ids.add(category.id);
    }
    const nameIssue = localizedTextIssue(category.name, `${path}.name`);
    if (nameIssue) issues.push(nameIssue);
  });
  return { issues, ids };
}

function newsIssues(item: unknown, path: string): string[] {
  if (!isRecord(item)) return [`${path} is not an object`];
  const issues: string[] = [];
  const textIssue = localizedTextIssue(item.text, `${path}.text`);
  if (textIssue) issues.push(textIssue);
  if (
    typeof item.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
    Number.isNaN(Date.parse(item.date))
  ) {
    issues.push(`${path}.date must be a date written YYYY-MM-DD`);
  }
  if (item.url !== undefined && !isWebUrl(item.url)) {
    issues.push(`${path}.url must be an http or https URL`);
  }
  return issues;
}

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

  const categories = categoryIssues(raw.categories);
  issues.push(...categories.issues);

  if (raw.services !== undefined) {
    if (!Array.isArray(raw.services)) {
      issues.push("services must be an array");
    } else {
      raw.services.forEach((service, i) =>
        issues.push(...serviceIssues(service, `services[${i}]`, categories.ids)),
      );
    }
  }

  if (raw.news !== undefined) {
    if (!Array.isArray(raw.news)) {
      issues.push("news must be an array");
    } else {
      raw.news.forEach((item, i) => issues.push(...newsIssues(item, `news[${i}]`)));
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
  const config = raw as Omit<AppConfig, "services" | "categories" | "news" | "widgets"> &
    Partial<Pick<AppConfig, "services" | "categories" | "news" | "widgets">>;
  return {
    ...config,
    services: config.services ?? [],
    categories: config.categories ?? [],
    news: config.news ?? [],
    widgets: config.widgets ?? [],
  };
}
