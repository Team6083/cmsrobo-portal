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
