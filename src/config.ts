import { ConfigError, loadRuntimeConfig } from "@team6083/ui";
import { useRouteLoaderData } from "react-router";

import { configIssues, normalizeConfig, type AppConfig } from "./config-schema";

export type { AppConfig, SearchSourceConfig, SearchSourceType, WidgetConfig, WidgetType } from "./config-schema";

// The app checks all of config.json itself, without baseConfigIssues from
// @team6083/ui: the build runs the same checks in Node (config-schema.ts, no
// imports), and a portal that calls no other API may leave `apis` empty.
export function parseConfig(raw: unknown): AppConfig {
  const issues = configIssues(raw);
  if (issues.length > 0) throw new ConfigError(issues);
  return normalizeConfig(raw);
}

/**
 * Fetches and checks config.json (root's clientLoader). Throws a ConfigError,
 * which root's ErrorBoundary shows as the configuration error page.
 */
export function loadConfig(): Promise<AppConfig> {
  return loadRuntimeConfig({ parse: parseConfig, basePath: import.meta.env.BASE_URL });
}

/** config.json, as root's clientLoader loaded it; only below root's App. */
export function useRuntimeConfig(): AppConfig {
  const data = useRouteLoaderData("root") as { config: AppConfig } | undefined;
  if (!data) throw new Error("useRuntimeConfig is used outside the app, before config.json has loaded");
  return data.config;
}

/** The base URL of one API from config.json; throws if it isn't configured. */
export function useApiBaseUrl(name: string): string {
  const api = useRuntimeConfig().apis[name];
  if (!api) throw new Error(`API "${name}" is not in config.json apis`);
  return api.baseUrl;
}
