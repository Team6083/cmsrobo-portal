import type { SearchRequest } from "../search/types";
import { shareRenewal, UnexpectedResponseError } from "./api";
import { searchCompanies, searchParts } from "./partbook";
import { searchBatches, searchVendorOrders } from "./procurement-hub";
import { plainText, searchMessages } from "./scrollback";

const fetchMock = vi.fn<typeof fetch>();
const request: SearchRequest = {
  baseUrl: "https://api.example.org",
  appUrl: "https://app.example.org/sub/",
  tokens: { token: () => "token", renew: async () => undefined },
  query: "M5 & co",
};
const answer = (body: unknown) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("search adapters", () => {
  it("finds parts, with the way to the rest", async () => {
    answer({ items: [{ id: "a", name: "M5 bolt", description: "" }], nextCursor: "x" });
    expect(await searchParts(request)).toEqual({
      hits: [{ id: "a", title: "M5 bolt", detail: undefined, href: "https://app.example.org/sub/parts/a" }],
      moreHref: "https://app.example.org/sub/parts?q=M5+%26+co",
    });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.example.org/api/v1/parts?q=M5+%26+co&limit=5");
  });

  it("finds companies, batches and vendor orders", async () => {
    answer({ items: [{ id: "c", name: "Acme", aliases: ["A", "B"] }], nextCursor: null });
    expect((await searchCompanies(request)).hits[0]).toMatchObject({ title: "Acme", detail: "A, B" });
    answer({ items: [{ id: "b", number: null, title: "Draft", description: "" }], nextCursor: null });
    expect(await searchBatches(request)).toMatchObject({ hits: [{ title: "Draft" }], moreHref: undefined });
    answer({ items: [{ id: "v", number: 12, vendorName: "Acme", externalOrderNo: "X-1" }], nextCursor: null });
    expect((await searchVendorOrders(request)).hits[0]).toMatchObject({
      title: "VO-12 Acme",
      detail: "X-1",
      href: "https://app.example.org/sub/vendor-orders/v",
    });
  });

  it("names a message without text by its files", async () => {
    answer({ messages: [{ channel: "C", ts: "1.2", files: [{ name: "a.pdf" }] }] });
    expect((await searchMessages(request)).hits[0]).toMatchObject({
      title: "a.pdf",
      href: "https://app.example.org/sub/c/C?ts=1.2",
    });
  });

  it("refuses an unexpected shape", async () => {
    answer({ parts: [] });
    await expect(searchParts(request)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});

it("turns Slack's markup into text", () => {
  expect(plainText("<@U1> <@U2|ada> in <#C1|general>\n<!here> <https://x.org|x> <https://y.org> 1 &lt; 2")).toBe(
    "@… @ada in #general @here x https://y.org 1 < 2",
  );
});

it("renews the token once for requests side by side", async () => {
  const renew = vi.fn(async () => "new");
  expect(await Promise.all([shareRenewal(renew), shareRenewal(renew)])).toEqual(["new", "new"]);
  expect(renew).toHaveBeenCalledOnce();
  await shareRenewal(renew);
  expect(renew).toHaveBeenCalledTimes(2);
});
