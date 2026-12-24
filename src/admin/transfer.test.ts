import { contentFile, contentFileName, newNews, readContentFile } from "./transfer";

const services = {
  categories: [{ id: "docs", name: "Docs", visibility: "public" as const }],
  services: [
    { url: "https://wiki.example.test/", name: "Wiki", beta: false, category: "docs", visibility: "public" as const },
  ],
};

describe("the content file", () => {
  it("exports categories, services and news without the API's ids, versions or times", () => {
    const news = [
      {
        id: 7,
        version: 3,
        text: "Hello",
        date: "2026-12-01",
        visibility: "restricted" as const,
        audience: { groups: ["/members"] },
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
      },
    ];
    expect(contentFile(services, news)).toEqual({
      icons: "lucide",
      ...services,
      news: [{ text: "Hello", date: "2026-12-01", visibility: "restricted", audience: { groups: ["/members"] } }],
    });
  });

  it("imports what it exported", () => {
    const file = contentFile(services, [{ id: 1, version: 1, text: "Hi", date: "2026-12-01", visibility: "public", createdAt: "x", updatedAt: "x" }]);
    const read = readContentFile(JSON.parse(JSON.stringify(file)));
    expect(read.problems).toEqual([]);
    expect(read.services).toEqual(services);
    expect(read.news).toEqual([{ text: "Hi", date: "2026-12-01", visibility: "public" }]);
  });

  it("recreates same-day news oldest first so the highest new ID still belongs to the first item", () => {
    const news = ["C", "B", "A"].map((text, index) => ({
      id: 3 - index, version: 1, text, date: "2026-12-01", visibility: "public" as const, createdAt: "x", updatedAt: "x",
    }));
    const read = readContentFile(contentFile(services, news));
    expect(newNews([], read.news).map((item) => item.text)).toEqual(["A", "B", "C"]);
  });

  it("imports an old config.json: everything public, the rest of the file ignored", () => {
    const read = readContentFile({
      oidc: { authority: "https://auth.example.test" },
      categories: [{ id: "docs", name: "Docs" }],
      services: [{ url: "https://wiki.example.test/", name: "Wiki", category: "docs" }],
      news: [{ text: "Hi", date: "2026-12-01" }],
    });
    expect(read.problems).toEqual([]);
    expect(read.services).toEqual(services);
    expect(read.news).toEqual([{ text: "Hi", date: "2026-12-01", visibility: "public" }]);
  });

  it("gives an old file's icons their Lucide names, and takes an exported file's as they are", () => {
    const withIcon = (icon: string) => [{ ...services.services[0], icon }];
    const old = readContentFile({ ...services, services: withIcon("book") });
    expect(old.services?.services[0].icon).toBe("book-open");
    expect(old.renamedIcons).toEqual([{ from: "book", to: "book-open" }]);
    const exported = readContentFile(contentFile({ ...services, services: withIcon("book") }, []));
    expect(exported.services?.services[0].icon).toBe("book");
    expect(exported.renamedIcons).toBeUndefined();
  });

  it("refuses an icon Lucide doesn't have", () => {
    const read = readContentFile({ ...services, services: [{ ...services.services[0], icon: "no-such-icon" }] });
    expect(read.problems).toEqual([expect.objectContaining({ field: "services[0].icon", code: "not_found" })]);
  });

  it("leaves the services alone for a file with only news", () => {
    expect(readContentFile({ news: [] }).services).toBeUndefined();
  });

  it("lists every problem, with where it is, and refuses a file without content", () => {
    const read = readContentFile({
      services: [{ url: "not a url", name: "Wiki", category: "missing" }],
      news: [{ text: "Hi", date: "yesterday" }],
    });
    expect(read.problems.map((problem) => problem.field)).toEqual(
      expect.arrayContaining(["services[0].url", "services[0].category", "news[0].date"]),
    );
    expect(readContentFile({ apis: {} }).problems).toHaveLength(1);
    expect(readContentFile([]).problems.length).toBeGreaterThan(0);
  });

  it("adds only news that isn't there yet, by date and text", () => {
    const existing = [{ date: "2026-12-01", text: "Hi" }];
    expect(
      newNews(existing, [
        { date: "2026-12-01", text: "Hi", visibility: "public" },
        { date: "2026-12-02", text: "Hi", visibility: "public" },
        { date: "2026-12-02", text: "Hi", visibility: "public" },
      ]),
    ).toEqual([{ date: "2026-12-02", text: "Hi", visibility: "public" }]);
  });

  it("names the file with the date", () => {
    expect(contentFileName(new Date("2026-12-23T10:00:00Z"))).toBe("portal-content-2026-12-23.json");
  });
});
