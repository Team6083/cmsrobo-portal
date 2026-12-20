import { ConfigError, createRuntimeConfig } from "@team6083/ui";

import { configIssues, normalizeConfig, type AppConfig } from "./config-schema";

export type { AppConfig, LocalizedText, ServiceConfig, ServiceIcon } from "./config-schema";

// The app checks config.json itself because @team6083/ui doesn't accept `apis`
// yet (https://github.com/Team6083/ui/issues/71).
export function parseConfig(raw: unknown): AppConfig {
  const issues = configIssues(raw);
  if (issues.length > 0) throw new ConfigError(issues);
  return normalizeConfig(raw);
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
