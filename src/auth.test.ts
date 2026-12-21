import { safeReturnPath, silentSignInFallback } from "./auth";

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

describe("silentSignInFallback", () => {
  const callbackError = (inner: unknown) => ({ name: "ErrorResponse", message: "x", innerError: inner });

  it.each(["login_required", "interaction_required", "consent_required", "account_selection_required"])(
    "goes back to the page after %s",
    (error) => {
      expect(silentSignInFallback(callbackError({ error, state: "/a?b=1" }))).toBe("/a?b=1");
    },
  );

  it("goes home when the page isn't an in-app path", () => {
    expect(silentSignInFallback(callbackError({ error: "login_required", state: "//evil.example.org" }))).toBe("/");
  });

  it.each([
    callbackError({ error: "access_denied", state: "/" }),
    callbackError(new Error("network")),
    undefined,
  ])("leaves other errors to the callback page: %o", (error) => {
    expect(silentSignInFallback(error)).toBeUndefined();
  });
});
