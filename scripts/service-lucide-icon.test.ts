// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { lucideFromOld, oldFromLucide } from "../src/old-icons.ts";
import { isLucideIcon } from "../src/services-document.ts";

const sql = (name: string) => readFileSync(`migrations/${name}`, "utf8");

/** Every icon name the portal had of its own. */
const OLD = ["archive", "book", "chart", "clock", "folder", "key", "link", "mail", "message", "printer", "scan", "tag"];

describe("0002_service_lucide_icon.sql", () => {
  it("leaves what the code still serving reads as it was, and turns away older drafts", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(sql("0001_init.sql"));
    const insert = db.prepare("INSERT INTO services (url, name, icon, position) VALUES ('https://x.example/', '\"X\"', ?, ?)");
    OLD.forEach((icon, i) => insert.run(icon, i));
    db.exec(sql("0002_service_lucide_icon.sql"));
    const rows = db.prepare("SELECT icon, lucide_icon FROM services ORDER BY position").all();
    expect(rows).toEqual(OLD.map((icon) => ({ icon, lucide_icon: null })));
    expect(db.prepare("SELECT version FROM services_version").get()).toEqual({ version: 2 });
  });
});

describe("old icon names", () => {
  it("each have a Lucide name, and lead back from it", () => {
    for (const icon of OLD) {
      expect(isLucideIcon(lucideFromOld(icon))).toBe(true);
      expect(oldFromLucide(lucideFromOld(icon))).toBe(icon);
    }
    expect(oldFromLucide("book")).toBeUndefined();
  });
});
