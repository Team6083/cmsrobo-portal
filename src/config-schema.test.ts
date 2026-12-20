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
});

describe("normalizeConfig", () => {
  it("defaults services to none", () => {
    expect(normalizeConfig(valid).services).toEqual([]);
  });

  it("defaults news to none", () => {
    expect(normalizeConfig(valid).news).toEqual([]);
  });
});
