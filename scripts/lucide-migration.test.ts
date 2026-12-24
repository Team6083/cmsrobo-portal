// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { isLucideIcon, OLD_ICONS } from "../src/services-document.ts";

const sql = (name: string) => readFileSync(`migrations/${name}`, "utf8");

/** Every icon name the portal had of its own. */
const BEFORE = ["archive", "book", "chart", "clock", "folder", "key", "link", "mail", "message", "printer", "scan", "tag"];

describe("0002_lucide_icons.sql", () => {
  it("renames stored icons as an import of an old file does, to names Lucide has", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(sql("0001_init.sql"));
    const insert = db.prepare("INSERT INTO services (url, name, icon, position) VALUES ('https://x.example/', '\"X\"', ?, ?)");
    [...BEFORE, null].forEach((icon, i) => insert.run(icon, i));
    db.exec(sql("0002_lucide_icons.sql"));
    const icons = db.prepare("SELECT icon FROM services ORDER BY position").all().map((row) => row.icon);
    expect(icons).toEqual([...BEFORE.map((icon) => OLD_ICONS[icon] ?? icon), null]);
    expect(icons.slice(0, -1).every((icon) => isLucideIcon(String(icon)))).toBe(true);
    expect(db.prepare("SELECT version FROM services_version").get()).toEqual({ version: 2 });
  });
});
