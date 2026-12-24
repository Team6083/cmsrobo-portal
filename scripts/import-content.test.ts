// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { importSql } from "./import-content.ts";

const MIGRATIONS = resolve(__dirname, "../migrations");

/** A fresh SQLite database with the Worker's migrations, standing in for D1. */
function database() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  return db;
}

const old = {
  apis: {},
  oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
  categories: [{ id: "docs", name: { en: "Documents", "zh-TW": "文件" } }],
  services: [
    { url: "https://wiki.example.org/", name: "Wiki's", icon: "book", category: "docs" },
    { url: "https://chat.example.org/", name: "Chat", beta: true },
  ],
  news: [{ text: "Lab cleanup", date: "2026-12-18", url: "https://wiki.example.org/cleanup" }],
};

describe("importSql", () => {
  it("moves the categories, services and news into the database, all public", () => {
    const db = database();
    db.exec(importSql(old, "2026-12-21T00:00:00.000Z"));

    expect(db.prepare("SELECT id, name, position, visibility FROM categories").all()).toEqual([
      { id: "docs", name: '{"en":"Documents","zh-TW":"文件"}', position: 0, visibility: "public" },
    ]);
    expect(db.prepare("SELECT url, name, icon, lucide_icon, beta, category_id, position, visibility FROM services ORDER BY position").all()).toEqual([
      { url: "https://wiki.example.org/", name: '"Wiki\'s"', icon: "book", lucide_icon: "book-open", beta: 0, category_id: "docs", position: 0, visibility: "public" },
      { url: "https://chat.example.org/", name: '"Chat"', icon: null, lucide_icon: null, beta: 1, category_id: null, position: 1, visibility: "public" },
    ]);
    expect(db.prepare("SELECT text, date, url, visibility, version FROM news").all()).toEqual([
      { text: '"Lab cleanup"', date: "2026-12-18", url: "https://wiki.example.org/cleanup", visibility: "public", version: 1 },
    ]);
    expect(db.prepare("SELECT version FROM services_version").get()).toEqual({ version: 2 });
    expect(db.prepare("SELECT actor, action, objectType FROM audit_log").all()).toEqual([
      { actor: "import-content", action: "replace", objectType: "services" },
    ]);
  });

  it("preserves the file order for news on the same date", () => {
    const db = database();
    const news = ["C", "B", "A"].map((text) => ({ text, date: "2026-12-18" }));
    db.exec(importSql({ news }));
    expect(db.prepare("SELECT json_extract(text, '$') AS text, date FROM news ORDER BY date DESC, id DESC").all()).toEqual(news);
  });

  it("refuses to run on a database that already has content", () => {
    const db = database();
    db.exec(importSql(old));
    expect(() => db.exec(importSql(old))).toThrow(/UNIQUE|PRIMARY KEY/);
    expect(db.prepare("SELECT COUNT(*) AS n FROM services").get()).toEqual({ n: 2 });
  });

  it("names every item that breaks the API's rules", () => {
    expect(() =>
      importSql({
        services: [{ url: "javascript:alert(1)", name: "x", category: "nope" }],
        news: [{ text: "", date: "18/12/2026" }],
      }),
    ).toThrow(/services\[0\]\.url[\s\S]*services\[0\]\.category[\s\S]*news\[0\]\.text[\s\S]*news\[0\]\.date/);
  });

  it("imports nothing but the version bump from a config without content", () => {
    const db = database();
    db.exec(importSql({}));
    expect(db.prepare("SELECT COUNT(*) AS n FROM services").get()).toEqual({ n: 0 });
  });
});
