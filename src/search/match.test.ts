import { matches } from "./match";

const wiki = ["Wiki", { en: "Guides", "zh-TW": "教學" }, undefined, { en: "Documents", "zh-TW": "文件" }];

describe("matches", () => {
  it.each(["  ", "WIKI", "ｗｉｋｉ", "guide", "教學", "文件", "wiki docu"])("finds the wiki by %j", (typed) => {
    expect(matches(typed, wiki)).toBe(true);
  });

  it("needs every word to match", () => {
    expect(matches("wiki chat", wiki)).toBe(false);
  });
});
