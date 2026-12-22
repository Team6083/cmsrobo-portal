import { NewsInputSchema, ServicesDocumentSchema, fieldErrors } from "../content-schema";
import {
  emptyService,
  formPath,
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
