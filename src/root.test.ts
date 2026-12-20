import type { AppConfig } from "./config";
import i18n from "./i18n";
import { meta } from "./root";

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

  it("follows the current language", async () => {
    await i18n.changeLanguage("zh-TW");
    expect(title({ config })).toEqual([{ title: "入口網站 · Example Robotics" }]);
  });

  it("leaves out the organization when it isn't configured", () => {
    expect(title({ config: { ...config, orgName: undefined } })).toEqual([{ title: "Portal" }]);
  });

  it("still has a title when config.json didn't load", () => {
    expect(title(undefined)).toEqual([{ title: "Portal" }]);
  });
});
