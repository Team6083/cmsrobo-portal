import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

import { createNews, deleteNews, readServices, replaceServices, updateNews } from "./store";
import { resetDatabase } from "./test/helpers";

const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())?.n;

beforeEach(resetDatabase);

describe("writes that lose a race", () => {
  it("leave the services and the audit log alone", async () => {
    const first = { categories: [], services: [{ url: "https://a.test/", name: "A", beta: false, visibility: "public" as const }] };
    expect(await replaceServices(env.DB, first, 1, "alice", [])).toBe(2);
    // Bob read version 1 too.
    expect(await replaceServices(env.DB, { categories: [], services: [] }, 1, "bob", [])).toBeUndefined();
    const now = await readServices(env.DB);
    expect(now.version).toBe(2);
    expect(now.services.map((service) => service.name)).toEqual(["A"]);
    expect(await count("SELECT COUNT(*) AS n FROM audit_log")).toBe(1);
  });

  it("leave a news item and the audit log alone", async () => {
    const item = await createNews(env.DB, { text: "Hi", date: "2026-12-21", visibility: "public" }, "alice");
    const stale = { ...item };
    expect(await updateNews(env.DB, item, { text: "Alice", date: "2026-12-21", visibility: "public" }, "alice")).toBeTruthy();
    expect(await updateNews(env.DB, stale, { text: "Bob", date: "2026-12-21", visibility: "public" }, "bob")).toBeUndefined();
    expect(await deleteNews(env.DB, stale, "bob")).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM news")).toBe(1);
    const actions = await env.DB.prepare("SELECT action, actor FROM audit_log ORDER BY id").all();
    expect(actions.results).toEqual([
      { action: "create", actor: "alice" },
      { action: "update", actor: "alice" },
    ]);
  });
});
