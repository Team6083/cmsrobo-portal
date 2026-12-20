import { safeReturnPath } from "./auth";

describe("safeReturnPath", () => {
  it.each(["/", "/services", "/a?b=1#c"])("keeps the in-app path %s", (path) => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([
    "//evil.example.org",
    "/\\evil.example.org",
    "https://evil.example.org/",
    "services",
    "",
    undefined,
    42,
  ])("sends %s home", (state) => {
    expect(safeReturnPath(state)).toBe("/");
  });
});
