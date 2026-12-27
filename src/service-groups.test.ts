import { groupServices } from "./service-groups";

describe("groupServices", () => {
  const wiki = { url: "https://wiki/", name: "Wiki", beta: false, category: "docs" };
  const chat = { url: "https://chat/", name: "Chat", beta: false, category: "talk" };
  const misc = { url: "https://misc/", name: "Misc", beta: false };

  it("follows the categories' order and leaves out empty ones", () => {
    const categories = [
      { id: "talk", name: "Talk" },
      { id: "empty", name: "Empty" },
      { id: "docs", name: "Docs" },
    ];
    expect(groupServices([wiki, misc, chat], categories)).toEqual([
      { category: categories[0], services: [chat] },
      { category: categories[2], services: [wiki] },
      { services: [misc] },
    ]);
  });

  it("puts everything in one group without categories", () => {
    expect(groupServices([wiki, misc], [])).toEqual([{ services: [wiki, misc] }]);
  });
});
