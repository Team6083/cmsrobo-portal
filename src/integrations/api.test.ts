import { ApiError } from "@team6083/ui";

import { getJson, UnexpectedResponseError } from "./api";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const authHeader = (call: number) =>
  (fetchMock.mock.calls[call][1]?.headers as Record<string, string>).Authorization;

describe("getJson", () => {
  it("sends the bearer token", async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    const tokens = { token: () => "a", renew: vi.fn() };
    await expect(getJson("https://api.example.org/x", tokens)).resolves.toEqual({ ok: true });
    expect(authHeader(0)).toBe("Bearer a");
    expect(tokens.renew).not.toHaveBeenCalled();
  });

  it("renews once on 401 and retries with the new token", async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { error: { code: "unauthenticated", message: "" } }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    const tokens = { token: () => "old", renew: vi.fn().mockResolvedValue("new") };
    await expect(getJson("https://api.example.org/x", tokens)).resolves.toEqual({ ok: true });
    expect(authHeader(1)).toBe("Bearer new");
  });

  it("gives up after the retry is refused too, without signing in again", async () => {
    fetchMock.mockResolvedValue(json(401, { error: { code: "unauthenticated", message: "" } }));
    const tokens = { token: () => "old", renew: vi.fn().mockResolvedValue("new") };
    const error = await getJson("https://api.example.org/x", tokens).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(tokens.renew).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reads the API's error code", async () => {
    fetchMock.mockResolvedValue(json(403, { error: { code: "missing_role", message: "no" } }));
    const error = await getJson("https://api.example.org/x", { token: () => "a", renew: vi.fn() }).catch(
      (e: unknown) => e,
    );
    expect((error as ApiError).code).toBe("missing_role");
  });

  it("turns an unreachable API into a network_error", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const error = await getJson("https://api.example.org/x", { token: () => "a", renew: vi.fn() }).catch(
      (e: unknown) => e,
    );
    expect((error as ApiError).code).toBe("network_error");
    expect((error as ApiError).status).toBe(0);
  });

  it("rejects a body that isn't JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 200 }));
    await expect(
      getJson("https://api.example.org/x", { token: () => "a", renew: vi.fn() }),
    ).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
