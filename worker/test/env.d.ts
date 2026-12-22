// The bindings vitest.worker.config.ts gives the tests, as `env` from
// cloudflare:workers sees them.
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
