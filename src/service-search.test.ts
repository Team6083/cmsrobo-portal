import { searchServices } from "./service-search";

const wiki = { url: "https://wiki/", name: "Wiki", description: { en: "Guides", "zh-TW": "教學" }, beta: false };
const chat = { url: "https://chat/", name: { en: "Chat", "zh-TW": "聊天室" }, note: "Ask IT", beta: false };
const category = { id: "docs", name: { en: "Documents", "zh-TW": "文件" } };
const groups = [{ category, services: [wiki] }, { services: [chat] }];

describe("searchServices", () => {
  it("keeps everything when nothing is typed", () => {
    expect(searchServices(groups, "  ")).toEqual(groups);
  });

  it.each(["WIKI", "ｗｉｋｉ", "guide", "教學", "文件", "wiki docu"])("finds the wiki by %s", (typed) => {
    expect(searchServices(groups, typed)).toEqual([groups[0]]);
  });

  it("looks in notes and names in any language", () => {
    expect(searchServices(groups, "ask it")).toEqual([groups[1]]);
    expect(searchServices(groups, "聊天")).toEqual([groups[1]]);
  });

  it("needs every word to match", () => {
    expect(searchServices(groups, "wiki chat")).toEqual([]);
  });
});
