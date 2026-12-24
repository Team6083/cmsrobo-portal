import { iconNameFrom } from "./icon-name";
import { searchIcons } from "./icon-search";

describe("searchIcons", () => {
  it("puts the name itself first, then names that start with it", () => {
    const found = searchIcons("package");
    expect(found[0]).toBe("package");
    expect(found).toContain("package-search");
  });

  it("finds an icon by its tags", () => {
    expect(searchIcons("robot")).not.toContain("bot");
    expect(searchIcons("robot", { bot: ["robot", "ai"] })).toContain("bot");
  });

  it("suggests real icons before anything is typed, and nothing for nonsense", () => {
    for (const name of searchIcons("")) expect(searchIcons(name)[0]).toBe(name);
    expect(searchIcons("zzzz")).toEqual([]);
  });

  it("reads a name typed with capitals and spaces", () => {
    expect(iconNameFrom(" Shopping Cart ")).toBe("shopping-cart");
  });
});
