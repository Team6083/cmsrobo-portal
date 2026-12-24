// What PUT /api/v1/admin/services takes, checked whole. Apart from
// content-schema.ts because it needs every Lucide name, which the home page
// shouldn't have to load.

import { z } from "zod";

import { CategorySchema, custom, ServiceSchema } from "./content-schema.ts";
import { LUCIDE_NAMES } from "./lucide-names.ts";

const names = new Set(LUCIDE_NAMES);

export const isLucideIcon = (name: string) => names.has(name);

/** Every category and service, in order: what PUT /api/v1/admin/services replaces. */
export const ServicesDocumentSchema = z
  .strictObject({
    categories: z.array(CategorySchema).max(100),
    services: z.array(ServiceSchema).max(500),
  })
  .superRefine((doc, ctx) => {
    const ids = new Set<string>();
    doc.categories.forEach((category, i) => {
      if (ids.has(category.id)) {
        ctx.addIssue({ ...custom("duplicate", "Another category has this id"), path: ["categories", i, "id"] });
      }
      ids.add(category.id);
    });
    doc.services.forEach((service, i) => {
      if (service.category !== undefined && !ids.has(service.category)) {
        ctx.addIssue({
          ...custom("not_found", "No category has this id"),
          path: ["services", i, "category"],
        });
      }
      if (service.icon !== undefined && !isLucideIcon(service.icon)) {
        ctx.addIssue({
          ...custom("not_found", "No Lucide icon has this name"),
          path: ["services", i, "icon"],
        });
      }
    });
  });

/**
 * The portal's own icon names from before it took Lucide's, and the Lucide
 * icon each one showed. Some are also Lucide names, of another picture
 * (book, folder), so only content known to be old may go through this.
 * migrations/0002_lucide_icons.sql did the same to the database.
 */
export const OLD_ICONS: Readonly<Record<string, string>> = {
  book: "book-open",
  chart: "chart-line",
  folder: "folder-git-2",
  key: "key-round",
  message: "messages-square",
  scan: "scan-barcode",
};
