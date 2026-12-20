import { localize } from "./services";

describe("localize", () => {
  it("returns plain text as is", () => {
    expect(localize("Wiki", "zh-TW")).toBe("Wiki");
  });

  it("picks the current language, then English, then any", () => {
    const text = { en: "Account", "zh-TW": "帳號管理" };
    expect(localize(text, "zh-TW")).toBe("帳號管理");
    expect(localize(text, "fr")).toBe("Account");
    expect(localize({ "zh-TW": "帳號管理" }, "en")).toBe("帳號管理");
  });
});
