// Types for wrangler-config.mjs, which the build runs as plain JavaScript.

export declare const COMPATIBILITY_DATE: string;
export declare const DEFAULT_OIDC_AUDIENCE: string;
export declare const D1_BINDING: string;
export declare function issuerOf(authority: string | undefined): string;
export declare const MIGRATIONS_DIR: string;
export declare const RATE_LIMITS: { name: string; id: number; limit: number }[];
export declare const OBSERVABILITY: Observability;

type Observability = { enabled: boolean; logs: { enabled: boolean; invocation_logs: boolean } };
type Database = { name: string; id: string };
type D1 = { binding: string; database_name: string; database_id: string; migrations_dir: string };
type RateLimit = { name: string; namespace_id: string; simple: { limit: number; period: number } };

export declare function wranglerConfig(options: {
  name: string;
  workersDev: boolean;
  previewUrls: boolean;
  assetsDirectory: string;
  database: Database;
  vars: Record<string, string>;
}): {
  $schema: string;
  name: string;
  main: string;
  compatibility_date: string;
  workers_dev: boolean;
  preview_urls: boolean;
  assets: { directory: string; binding: string; not_found_handling: string; run_worker_first: string[] };
  observability: Observability;
  d1_databases: D1[];
  ratelimits: RateLimit[];
  vars: Record<string, string>;
  previews: { observability: Observability; d1_databases: D1[]; ratelimits: RateLimit[]; vars: Record<string, string> };
};

export declare function generated(config: unknown, script: string): string;
