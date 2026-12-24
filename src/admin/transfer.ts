// The content as one JSON file, to export and import: { categories,
// services, news }, the same fields an old config.json had, so one of those
// imports too. Every item is checked with the API's own schemas; anything
// else in the file (apis, oidc, ...) is ignored.

import { z } from "zod";

import {
  fieldErrors,
  NewsInputSchema,
  type AdminNews,
  type AdminServices,
  type FieldError,
  type NewsInput,
  type ServicesDocument,
} from "../content-schema.ts";
import { lucideFromOld } from "../old-icons.ts";
import { ServicesDocumentSchema } from "../services-document.ts";

export type ContentFile = {
  /** Says the icons are Lucide names; a file without it may have the portal's old ones. */
  icons: "lucide";
  categories: unknown[];
  services: unknown[];
  news: unknown[];
};

/** Drops undefined keys, so the file holds only what is set. */
const compact = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;

/** The saved content as a file: news without the API's ids, versions and times. */
export function contentFile(services: Omit<AdminServices, "version">, news: AdminNews[]): ContentFile {
  return {
    icons: "lucide",
    categories: services.categories.map((category) => compact({ ...category })),
    services: services.services.map((service) => compact({ ...service })),
    news: news.map(({ text, date, url, visibility, audience }) => compact({ text, date, url, visibility, audience })),
  };
}

export type ContentImport = {
  /** The categories and services to replace the current ones, when the file has either. */
  services?: ServicesDocument;
  news: NewsInput[];
  /** What keeps the file from importing; nothing imports while there are any. */
  problems: FieldError[];
  /** Old icon names in the file, and the Lucide names they were read as. */
  renamedIcons?: { from: string; to: string }[];
};

/** A service from before Lucide names, with its icon's Lucide name; notes the change in `renamed`. */
function withLucideIcon(service: unknown, renamed: Map<string, string>): unknown {
  if (typeof service !== "object" || service === null || !("icon" in service)) return service;
  const { icon } = service;
  if (typeof icon !== "string" || lucideFromOld(icon) === icon) return service;
  renamed.set(icon, lucideFromOld(icon));
  return { ...service, icon: lucideFromOld(icon) };
}

const FileSchema = z.object({
  icons: z.literal("lucide").optional(),
  categories: z.array(z.unknown()).optional(),
  services: z.array(z.unknown()).optional(),
  news: z.array(z.unknown()).optional(),
});

/** Reads a content file, checking every item as the API would. */
export function readContentFile(raw: unknown): ContentImport {
  const file = FileSchema.safeParse(raw);
  if (!file.success) return { news: [], problems: fieldErrors(file.error) };
  const renamed = new Map<string, string>();
  const { icons, categories, news } = file.data;
  const services = icons === "lucide" ? file.data.services : file.data.services?.map((service) => withLucideIcon(service, renamed));
  if (categories === undefined && services === undefined && news === undefined) {
    return {
      news: [],
      problems: [{ field: "", code: "required", message: "The file has no categories, services or news" }],
    };
  }

  const problems: FieldError[] = [];
  let doc: ServicesDocument | undefined;
  if (categories !== undefined || services !== undefined) {
    const parsed = ServicesDocumentSchema.safeParse({ categories: categories ?? [], services: services ?? [] });
    if (parsed.success) doc = parsed.data;
    else problems.push(...fieldErrors(parsed.error));
  }
  const parsedNews = z.array(NewsInputSchema).safeParse(news ?? []);
  if (!parsedNews.success) {
    problems.push(...fieldErrors(parsedNews.error).map((error) => ({ ...error, field: `news${error.field}` })));
  }
  return {
    services: doc,
    news: parsedNews.success ? parsedNews.data : [],
    problems,
    ...(renamed.size > 0 && { renamedIcons: [...renamed].map(([from, to]) => ({ from, to })) }),
  };
}

/** Same-day items are listed by descending ID. Insert the last one first to preserve file order. */
export const newsInCreationOrder = (items: readonly NewsInput[]) => [...items].reverse();

/** The imported news not already there, in creation order. The same date and text count as there. */
export function newNews(existing: Pick<AdminNews, "date" | "text">[], incoming: NewsInput[]): NewsInput[] {
  const key = (item: Pick<NewsInput, "date" | "text">) => `${item.date} ${JSON.stringify(item.text)}`;
  const seen = new Set(existing.map(key));
  const fresh = incoming.filter((item) => {
    if (seen.has(key(item))) return false;
    seen.add(key(item));
    return true;
  });
  return newsInCreationOrder(fresh);
}

/** A file name with today's date. */
export const contentFileName = (now = new Date()) => `portal-content-${now.toISOString().slice(0, 10)}.json`;
