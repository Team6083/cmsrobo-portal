import { NewsInputSchema, fieldErrors } from "../content-schema";
import { ServicesDocumentSchema } from "../services-document";
import {
  categoryIdProblem,
  effectiveVisibility,
  withoutCategory,
  type CategoryForm,
  categoryIdFrom,
  emptyCategory,
  emptyService,
  formPath,
  groupedIndexes,
  groupKeys,
  moveService,
  NO_CATEGORY,
  uniqueCategoryId,
  type ServiceForm,
  newsFromForm,
  newsToForm,
  servicesFromForm,
  servicesToForm,
  textFromForm,
  textToForm,
  toFormErrors,
} from "./forms";

describe("text", () => {
  it("keeps one language as a plain string, both as an object", () => {
    expect(textFromForm({ en: " Wiki ", zh: "" })).toBe("Wiki");
    expect(textFromForm({ en: "", zh: "文件" })).toEqual({ "zh-TW": "文件" });
    expect(textFromForm({ en: "Docs", zh: "文件" })).toEqual({ en: "Docs", "zh-TW": "文件" });
    expect(textFromForm({ en: " ", zh: "" })).toBeUndefined();
  });

  it("saves English alone as a plain string, which shows the same everywhere", () => {
    expect(textFromForm(textToForm({ en: "Admins only" }))).toBe("Admins only");
  });

  it("reads a plain string as English", () => {
    expect(textToForm("Wiki")).toEqual({ en: "Wiki", zh: "" });
    expect(textToForm({ "zh-TW": "文件" })).toEqual({ en: "", zh: "文件" });
  });
});

describe("services", () => {
  it("round-trips through the form unchanged", () => {
    const doc = ServicesDocumentSchema.parse({
      categories: [
        { id: "docs", name: { en: "Docs", "zh-TW": "文件" }, visibility: "restricted", audience: { groups: ["/members"] } },
      ],
      services: [
        { url: "https://wiki.example.org/", name: "Wiki", icon: "book", category: "docs", beta: true },
        {
          url: "https://admin.example.org/",
          name: "Admin",
          note: "Admins only",
          visibility: "restricted",
          audience: { roles: ["portal:admin"], groups: ["/it"] },
        },
      ],
    });
    expect(ServicesDocumentSchema.parse(servicesFromForm(servicesToForm(doc)))).toEqual(doc);
  });

  it("drops roles and groups unless the item is restricted", () => {
    const service = { ...emptyService(), url: "https://x.example.org/", name: { en: "X", zh: "" }, roles: "a", groups: "/g" };
    expect(servicesFromForm({ categories: [], services: [service] }).services[0]).not.toHaveProperty("audience");
    const restricted = servicesFromForm({ categories: [], services: [{ ...service, visibility: "restricted" }] });
    expect(restricted.services[0].audience).toEqual({ roles: ["a"], groups: ["/g"] });
  });
});

describe("news", () => {
  it("round-trips through the form unchanged", () => {
    const item = { id: 1, version: 3, createdAt: "", updatedAt: "", text: { en: "Cleanup", "zh-TW": "大掃除" }, date: "2026-12-18", url: "https://wiki.example.org/x", visibility: "signed_in" as const };
    expect(NewsInputSchema.parse(newsFromForm(newsToForm(item)))).toEqual({
      text: item.text,
      date: item.date,
      url: item.url,
      visibility: "signed_in",
    });
  });
});

describe("field errors", () => {
  it("puts each API error on the box that holds it", () => {
    expect(formPath("services[2].name")).toBe("services.2.name.en");
    expect(formPath("services[2].name.zh-TW")).toBe("services.2.name.zh");
    expect(formPath("categories[0].audience")).toBe("categories.0.roles");
    expect(formPath("categories[0].audience.groups[1]")).toBe("categories.0.groups");
    expect(formPath("text")).toBe("text.en");
    expect(formPath("audience.roles[0]")).toBe("roles");
  });

  it("marks a restricted item with nobody named", () => {
    const result = NewsInputSchema.safeParse(newsFromForm({ ...newsToForm(), text: { en: "x", zh: "" }, visibility: "restricted" }));
    expect(result.success).toBe(false);
    const errors = toFormErrors(fieldErrors(result.error!));
    expect(errors).toHaveProperty("roles");
  });
});

describe("moving services between categories", () => {
  const service = (name: string, category = ""): ServiceForm => ({ ...emptyService(), url: `https://${name}.test/`, name: { en: name, zh: "" }, category });
  const categories = [
    { ...emptyCategory(), id: "daily" },
    { ...emptyCategory(), id: "build" },
  ];
  const keys = groupKeys(categories);
  const names = (list: ServiceForm[]) => list.map((s) => `${s.name.en}:${s.category || "-"}`);

  it("groups services in category order, then those with none or an unknown one", () => {
    const list = [service("a", "build"), service("b"), service("c", "daily"), service("d", "gone")];
    expect(keys).toEqual(["daily", "build", NO_CATEGORY]);
    expect(Object.fromEntries(groupedIndexes(list, keys))).toEqual({ daily: [2], build: [0], [NO_CATEGORY]: [1, 3] });
  });

  it("reorders within a category and lists everything in group order", () => {
    const list = [service("a", "daily"), service("b", "build"), service("c", "daily")];
    expect(names(moveService(list, keys, { group: "daily", index: 1 }, { group: "daily", index: 0 }))).toEqual([
      "c:daily",
      "a:daily",
      "b:build",
    ]);
  });

  it("moves to another category, taking its ID, or to none, or to a group's end", () => {
    const list = [service("a", "daily"), service("b", "build")];
    expect(names(moveService(list, keys, { group: "daily", index: 0 }, { group: "build", index: 0 }))).toEqual([
      "a:build",
      "b:build",
    ]);
    expect(names(moveService(list, keys, { group: "build", index: 0 }, { group: NO_CATEGORY }))).toEqual([
      "a:daily",
      "b:-",
    ]);
    expect(names(moveService(list, keys, { group: "daily", index: 0 }, { group: "build" }))).toEqual(["b:build", "a:build"]);
  });

  it("leaves the list alone for a position that isn't there", () => {
    const list = [service("a", "daily")];
    expect(moveService(list, keys, { group: "build", index: 0 }, { group: "daily" })).toBe(list);
  });

  it("makes category IDs from headings, unique in the list", () => {
    expect(categoryIdFrom(" Build & Ship! ")).toBe("build-ship");
    expect(categoryIdFrom("日常")).toBe("");
    expect(uniqueCategoryId("build", ["build", "build-2"])).toBe("build-3");
    expect(uniqueCategoryId("", [])).toBe("category");
  });
});

describe("effectiveVisibility", () => {
  const v = (visibility: "public" | "signed_in" | "restricted", groups = "") => ({ visibility, roles: "", groups });

  it("takes the narrower of the service and its category", () => {
    expect(effectiveVisibility(v("public"), undefined)).toEqual({ shown: v("public"), by: "service" });
    // Public in a category is "use the category's".
    expect(effectiveVisibility(v("public"), v("public"))).toEqual({ shown: v("public"), by: "category" });
    expect(effectiveVisibility(v("public"), v("signed_in"))).toEqual({ shown: v("signed_in"), by: "category" });
    expect(effectiveVisibility(v("signed_in"), v("restricted", "/a"))).toEqual({
      shown: v("restricted", "/a"),
      by: "category",
    });
    expect(effectiveVisibility(v("restricted", "/b"), v("signed_in"))).toEqual({
      shown: v("restricted", "/b"),
      by: "service",
    });
  });

  it("says when both are restricted, since a viewer needs both", () => {
    expect(effectiveVisibility(v("restricted", "/b"), v("restricted", "/a")).by).toBe("both");
  });
});

describe("leaving a category", () => {
  const service = (over: Partial<ServiceForm> = {}): ServiceForm => ({
    ...emptyService(),
    url: "https://a.test/",
    name: { en: "A", zh: "" },
    category: "mech",
    ...over,
  });
  const mech: CategoryForm = { ...emptyCategory(), id: "mech", visibility: "restricted", groups: "/members/mechanical" };

  it("keeps a following service as narrow as its category was", () => {
    expect(withoutCategory(service(), mech)).toMatchObject({
      category: "",
      visibility: "restricted",
      groups: "/members/mechanical",
    });
    expect(withoutCategory(service({ visibility: "signed_in" }), mech).visibility).toBe("restricted");
  });

  it("keeps a service's own setting when it was as narrow, or the category public", () => {
    const own = service({ visibility: "restricted", groups: "/members/x" });
    expect(withoutCategory(own, mech)).toMatchObject({ visibility: "restricted", groups: "/members/x" });
    expect(withoutCategory(service(), { ...mech, visibility: "public", groups: "" }).visibility).toBe("public");
  });

  it("does the same when dragged out to Other, and not when moved between categories", () => {
    const docs: CategoryForm = { ...emptyCategory(), id: "docs" };
    const list = [service()];
    const keys = groupKeys([mech, docs]);
    const out = moveService(list, keys, { group: "mech", index: 0 }, { group: NO_CATEGORY }, [mech, docs]);
    expect(out[0]).toMatchObject({ category: "", visibility: "restricted", groups: "/members/mechanical" });
    const moved = moveService(list, keys, { group: "mech", index: 0 }, { group: "docs" }, [mech, docs]);
    expect(moved[0]).toMatchObject({ category: "docs", visibility: "public" });
  });

  it("refuses a blank or taken category ID", () => {
    expect(categoryIdProblem(" ", ["a"])).toBe("required");
    expect(categoryIdProblem("a ", [" a"])).toBe("duplicate");
    expect(categoryIdProblem("b", ["a"])).toBeUndefined();
  });
});
