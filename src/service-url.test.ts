import { serviceHref, usernameOnlyInQuery } from "./service-url";

const URL_WITH_USERNAME = "https://ai.example.test/login?sso=true&email={username}@example.test";

describe("serviceHref", () => {
  it("leaves an address without the placeholder as it is", () => {
    expect(serviceHref("https://wiki.example.test", "ada")).toBe("https://wiki.example.test");
  });

  it("fills in the username, encoded", () => {
    expect(serviceHref(URL_WITH_USERNAME, "ada")).toBe("https://ai.example.test/login?sso=true&email=ada@example.test");
    const href = serviceHref(URL_WITH_USERNAME, "a+b&sso=false#$&");
    expect([...new URL(href).searchParams]).toEqual([
      ["sso", "true"],
      ["email", "a+b&sso=false#$&@example.test"],
    ]);
  });

  it("drops the parameters that need a username when there is none", () => {
    expect(serviceHref(URL_WITH_USERNAME, undefined)).toBe("https://ai.example.test/login?sso=true");
    expect(serviceHref("https://ai.example.test/?u={username}#top", undefined)).toBe("https://ai.example.test/#top");
  });

  it.each(["ada", undefined])("leaves the placeholder alone outside the query (username: %s)", (username) => {
    for (const url of ["https://x.example.test/{username}", "https://x.example.test/?a=1#{username}"]) {
      expect(serviceHref(url, username)).toBe(url);
    }
    const target = new URL(serviceHref("https://x.example.test/{username}?u={username}#{username}", username));
    expect(target.pathname).toBe("/%7Busername%7D");
    expect(target.search).toBe(username ? "?u=ada" : "");
    expect(target.hash).toBe("#{username}");
  });
});

describe("usernameOnlyInQuery", () => {
  it.each(["https://wiki.example.test/", URL_WITH_USERNAME, "https://x.example.test/?a={username}&b={username}"])(
    "accepts %s",
    (url) => expect(usernameOnlyInQuery(url)).toBe(true),
  );

  it.each([
    "https://x.example.test/{username}",
    "https://{username}@x.example.test/",
    "https://x.example.test/#{username}",
    "https://x.example.test/{username}?u={username}",
  ])("refuses %s", (url) => expect(usernameOnlyInQuery(url)).toBe(false));
});
