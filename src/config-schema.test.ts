import { configIssues, normalizeConfig } from "./config-schema";

const valid = {
  apis: { orders: { baseUrl: "https://orders.example.org" } },
  oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
};

describe("configIssues", () => {
  it("accepts the required fields alone", () => {
    expect(configIssues(valid)).toEqual([]);
  });

  it("accepts services with plain and localized text", () => {
    expect(
      configIssues({
        ...valid,
        orgName: "Example",
        services: [
          { url: "https://wiki.example.org", name: "Wiki", icon: "book" },
          {
            url: "http://intranet.example.org",
            name: { en: "Archive", "zh-TW": "封存" },
            note: { en: "Ask an admin." },
            beta: true,
          },
        ],
      }),
    ).toEqual([]);
  });

  it("lists every problem at once", () => {
    expect(
      configIssues({
        apiBaseUrl: "https://api.example.org",
        apis: { orders: {} },
        oidc: { authority: "", clientId: "app-web" },
        orgName: "",
        services: [{ url: "javascript:alert(1)", name: {}, icon: "rocket", beta: "yes" }],
      }),
    ).toEqual([
      "apiBaseUrl is not used; list APIs under apis",
      "apis.orders.baseUrl is missing or empty",
      "oidc.authority is missing or empty",
      "oidc.scope is missing or empty",
      "orgName must be a non-empty string when set",
      "services[0].url must be an http or https URL",
      "services[0].name must be a non-empty string or an object of non-empty strings keyed by locale",
      expect.stringMatching(/^services\[0\]\.icon must be one of /),
      "services[0].beta must be true or false",
    ]);
  });

  it("rejects what isn't an object", () => {
    expect(configIssues([])).toEqual(["config.json is not a JSON object"]);
    expect(configIssues(null)).toEqual(["config.json is not a JSON object"]);
  });

  it("rejects services that aren't a list", () => {
    expect(configIssues({ ...valid, services: {} })).toEqual(["services must be an array"]);
  });

  it("accepts services that name a category", () => {
    expect(
      configIssues({
        ...valid,
        categories: [{ id: "docs", name: { en: "Documents", "zh-TW": "文件" } }],
        services: [{ url: "https://wiki.example.org", name: "Wiki", category: "docs" }],
      }),
    ).toEqual([]);
  });

  it("names each problem in the categories", () => {
    expect(
      configIssues({
        ...valid,
        categories: [{ id: "docs", name: "Docs" }, { id: "docs", name: "Again" }, { name: "" }],
        services: [{ url: "https://wiki.example.org", name: "Wiki", category: "tools" }],
      }),
    ).toEqual([
      'categories[1].id "docs" is used by another category',
      "categories[2].id is missing or empty",
      "categories[2].name must be a non-empty string or an object of non-empty strings keyed by locale",
      "services[0].category must be the id of one of the categories",
    ]);
  });

  it("accepts news with a date and an optional link", () => {
    expect(
      configIssues({
        ...valid,
        news: [
          { text: "Meeting moved to Friday", date: "2026-12-18" },
          {
            text: { en: "New wiki", "zh-TW": "新 wiki" },
            date: "2026-12-01",
            url: "https://wiki.example.org",
          },
        ],
      }),
    ).toEqual([]);
  });

  it("names each problem in a news item", () => {
    expect(
      configIssues({
        ...valid,
        news: [{ text: "", date: "18/12/2026", url: "javascript:alert(1)" }],
      }),
    ).toEqual([
      "news[0].text must be a non-empty string or an object of non-empty strings keyed by locale",
      "news[0].date must be a date written YYYY-MM-DD",
      "news[0].url must be an http or https URL",
    ]);
  });

  it("accepts a widget that names one of the apis", () => {
    expect(
      configIssues({
        ...valid,
        widgets: [{ type: "procurement-hub", api: "orders", url: "https://orders.example.org/" }],
      }),
    ).toEqual([]);
  });

  it("names each problem in a widget", () => {
    expect(
      configIssues({
        ...valid,
        widgets: [{ type: "weather", api: "parts", url: "javascript:alert(1)" }, "x"],
      }),
    ).toEqual([
      expect.stringMatching(/^widgets\[0\]\.type must be one of /),
      "widgets[0].api must be the name of one of the apis",
      "widgets[0].url must be an http or https URL",
      "widgets[1] is not an object",
    ]);
  });

  it("rejects widgets that aren't a list", () => {
    expect(configIssues({ ...valid, widgets: {} })).toEqual(["widgets must be an array"]);
  });
});

describe("normalizeConfig", () => {
  it("defaults services to none", () => {
    expect(normalizeConfig(valid).services).toEqual([]);
  });

  it("defaults categories to none", () => {
    expect(normalizeConfig(valid).categories).toEqual([]);
  });

  it("defaults news to none", () => {
    expect(normalizeConfig(valid).news).toEqual([]);
  });

  it("defaults widgets to none", () => {
    expect(normalizeConfig(valid).widgets).toEqual([]);
  });
});
