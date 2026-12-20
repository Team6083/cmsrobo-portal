import { ConfigError, createRuntimeConfig } from "@team6083/ui";

// config.json lists every API under `apis`, keyed by service name.
// TODO: switch to the @team6083/ui parser once it accepts `apis`
// (https://github.com/Team6083/ui/issues/71).
export type AppConfig = {
  apis: Record<string, { baseUrl: string }>;
  oidc: { authority: string; clientId: string; scope: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function parseConfig(raw: unknown): AppConfig {
  if (!isRecord(raw)) throw new ConfigError(["config.json is not a JSON object"]);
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

  if (issues.length > 0) throw new ConfigError(issues);
  return raw as AppConfig;
}

export const { RuntimeConfigProvider, useRuntimeConfig } =
  createRuntimeConfig<AppConfig>({
    parse: parseConfig,
    basePath: import.meta.env.BASE_URL,
  });

/** The base URL of one API from config.json; throws if it isn't configured. */
export function useApiBaseUrl(name: string): string {
  const api = useRuntimeConfig().apis[name];
  if (!api) throw new Error(`API "${name}" is not in config.json apis`);
  return api.baseUrl;
}
