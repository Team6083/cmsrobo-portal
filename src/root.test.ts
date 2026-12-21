import type { AppConfig } from "./config";
import i18n from "./i18n";
import { accountConsoleUrl, links, meta } from "./root";

const config: AppConfig = {
  apis: {},
  oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
  orgName: "Example Robotics",
  services: [],
  categories: [],
  news: [],
  widgets: [],
};

type MetaArgs = Parameters<typeof meta>[0];
const title = (loaderData: { config: AppConfig } | undefined) =>
  meta({ loaderData } as MetaArgs);

describe("root meta", () => {
  beforeEach(() => i18n.changeLanguage("en"));

  it("names the app and the organization", () => {
    expect(title({ config })).toEqual([{ title: "Portal · Example Robotics" }]);
  });

  it("is called Portal in every language", async () => {
    await i18n.changeLanguage("zh-TW");
    expect(title({ config })).toEqual([{ title: "Portal · Example Robotics" }]);
  });

  it("leaves out the organization when it isn't configured", () => {
    expect(title({ config: { ...config, orgName: undefined } })).toEqual([{ title: "Portal" }]);
  });

  it("still has a title when config.json didn't load", () => {
    expect(title(undefined)).toEqual([{ title: "Portal" }]);
  });
});

describe("accountConsoleUrl", () => {
  it("opens the realm's account console", () => {
    expect(accountConsoleUrl("https://auth.example.org/realms/x")).toBe(
      "https://auth.example.org/realms/x/account",
    );
  });

  it("ignores a trailing slash on the authority", () => {
    expect(accountConsoleUrl("https://auth.example.org/realms/x/")).toBe(
      "https://auth.example.org/realms/x/account",
    );
  });
});

describe("root links", () => {
  it("names the icons and the manifest that make the portal installable", () => {
    expect(links()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rel: "icon", href: "/icon.svg" }),
        expect.objectContaining({ rel: "apple-touch-icon", href: "/apple-touch-icon.png" }),
        expect.objectContaining({ rel: "manifest", href: "/manifest.webmanifest" }),
      ]),
    );
  });
});
