import { configIssues, normalizeConfig } from "./config-schema";

const valid = {
  apis: { orders: { baseUrl: "https://orders.example.org" } },
  oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
};

describe("configIssues", () => {
  it("accepts the required fields alone", () => {
    expect(configIssues(valid)).toEqual([]);
  });

  it("lists every problem at once", () => {
    expect(
      configIssues({
        apiBaseUrl: "https://api.example.org",
        apis: { orders: {} },
        oidc: { authority: "", clientId: "app-web" },
        orgName: "",
      }),
    ).toEqual([
      "apiBaseUrl is not used; list APIs under apis",
      "apis.orders.baseUrl is missing or empty",
      "oidc.authority is missing or empty",
      "oidc.scope is missing or empty",
      "orgName must be a non-empty string when set",
    ]);
  });

  it("rejects what isn't an object", () => {
    expect(configIssues([])).toEqual(["config.json is not a JSON object"]);
    expect(configIssues(null)).toEqual(["config.json is not a JSON object"]);
  });

  it("points services, categories and news at the admin page", () => {
    expect(configIssues({ ...valid, services: [], categories: [], news: [] })).toEqual([
      "services is no longer read from config.json; manage it on the portal's admin page",
      "categories is no longer read from config.json; manage it on the portal's admin page",
      "news is no longer read from config.json; manage it on the portal's admin page",
    ]);
  });

  it("accepts a widget that names one of the apis", () => {
    expect(
      configIssues({
        ...valid,
        widgets: [
          { type: "procurement-hub", api: "orders", url: "https://orders.example.org/" },
          { type: "work-orders", api: "orders", url: "https://orders.example.org/" },
        ],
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

describe("search sources", () => {
  const source = { type: "scrollback", api: "orders", url: "https://scrollback.example.org/w/alpha/" };

  it("accepts sources that name one of the apis, with or without a name", () => {
    expect(configIssues({ ...valid, search: [source, { ...source, name: "Alpha" }] })).toEqual([]);
  });

  it("lets only what the portal's own API searches leave out api", () => {
    const url = "https://wiki.example.org/";
    expect(configIssues({ ...valid, search: [{ type: "wikijs", url }] })).toEqual([]);
    expect(configIssues({ ...valid, search: [{ type: "wikijs", api: "x", url }, { type: "partbook", url }] })).toEqual([
      "search[0].api must be the name of one of the apis",
      "search[1].api must be the name of one of the apis",
    ]);
  });

  it("names each problem", () => {
    expect(configIssues({ ...valid, search: [{ type: "wiki", api: "x", url: "/", name: "" }] })).toEqual([
      "search[0].type must be one of partbook, procurement-hub, scrollback, wikijs",
      "search[0].api must be the name of one of the apis",
      "search[0].url must be an http or https URL",
      "search[0].name must be a non-empty string when set",
    ]);
    expect(configIssues({ ...valid, search: {} })).toEqual(["search must be an array"]);
  });
});

describe("normalizeConfig", () => {
  it("defaults widgets and search to none", () => {
    expect(normalizeConfig(valid)).toMatchObject({ widgets: [], search: [] });
  });
});
