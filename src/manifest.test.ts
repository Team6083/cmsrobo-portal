import { appTitle, normalizeBasePath, webManifest } from "./manifest";

describe("appTitle", () => {
  it("names the app and the organization", () => {
    expect(appTitle("Example Robotics")).toBe("Portal · Example Robotics");
  });

  it("leaves out a missing organization", () => {
    expect(appTitle(undefined)).toBe("Portal");
  });
});

describe("normalizeBasePath", () => {
  it.each([
    [undefined, "/"],
    ["", "/"],
    ["/", "/"],
    ["/portal", "/portal/"],
    ["portal/", "/portal/"],
    ["/a/b/", "/a/b/"],
  ])("turns %j into %j", (input, expected) => {
    expect(normalizeBasePath(input)).toBe(expected);
  });
});

describe("webManifest", () => {
  it("opens the home page in its own window, named after the organization", () => {
    const manifest = webManifest({ orgName: "Example Robotics" });
    expect(manifest).toMatchObject({
      name: "Portal · Example Robotics",
      short_name: "Portal",
      start_url: "/",
      scope: "/",
      display: "standalone",
    });
  });

  it("has the icons Chromium needs to install it", () => {
    const { icons } = webManifest({});
    expect(icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  it("stays under the base path", () => {
    const manifest = webManifest({ basePath: "/portal" });
    expect(manifest.start_url).toBe("/portal/");
    expect(manifest.scope).toBe("/portal/");
    expect(manifest.icons.every((icon) => icon.src.startsWith("/portal/"))).toBe(true);
  });
});
