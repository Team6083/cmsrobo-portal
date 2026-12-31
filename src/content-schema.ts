// The home page's content (categories, services, news) and who may see it.
// Shared by the SPA (admin forms, reading responses), the Worker (validating
// requests) and scripts/openapi.ts (api/openapi.yaml), so all three apply the
// same rules. No DOM or Workers APIs here.

import { z } from "zod";

import { usernameOnlyInQuery } from "./service-url.ts";

/** Who may see an item. */
export const VISIBILITIES = ["public", "signed_in", "restricted"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** A field-level problem, as the team's API error format lists them in details.fields. */
export type FieldError = { field: string; code: string; message: string };

/** A problem as zod reports it, with the code the API gives it. */
export const custom = (code: string, message: string) => ({ code: "custom" as const, message, params: { code } });

/** A non-empty string without leading or trailing whitespace, which the server never trims. */
function text(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .superRefine((value, ctx) => {
      if (value.trim() !== value) {
        ctx.addIssue(custom("surrounding_whitespace", "Remove the leading or trailing whitespace"));
      }
    });
}

const LOCALE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** Text in one language, or keyed by locale (`en`, `zh-TW`); `en` is the fallback. */
export const LocalizedTextSchema = z
  .union([
    text(500),
    z
      .record(z.string().regex(LOCALE), text(500))
      .refine((value) => Object.keys(value).length > 0, custom("required", "Give the text in at least one language")),
  ])
  .meta({ description: "A string, or an object of strings keyed by locale (en, zh-TW); en is the fallback." });
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

/** Only http(s) links, so content can't smuggle in javascript: URLs. */
export function isWebUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

const WebUrlSchema = text(2048)
  .refine(isWebUrl, custom("invalid", "Must be an http or https URL"))
  .meta({ format: "uri" });

/** Not marked as a URI: the placeholder's braces aren't allowed in one. */
const ServiceUrlSchema = text(2048)
  .refine(isWebUrl, custom("invalid", "Must be an http or https URL"))
  .refine(usernameOnlyInQuery, custom("username_outside_query", "{username} may only be in the query string"))
  .meta({
    description:
      "An http or https URL. {username} in its query string stands for the signed-in person's username, which the " +
      "page fills in; for a visitor it leaves out the parameters that have it.",
  });

/** A realm role, or `<client-id>:<role>` for a client role. */
const RoleSchema = text(255).regex(/^[^\s:,]+(:[^\s:,]+)?$/, "A realm role, or <client-id>:<role>");

/** A Keycloak group's full path, such as /members/mechanical. */
const GroupSchema = text(255).regex(/^(\/[^/]+)+$/, "A group's full path, such as /members/mechanical");

export const AudienceSchema = z
  .strictObject({
    roles: z.array(RoleSchema).max(50).optional(),
    groups: z.array(GroupSchema).max(50).optional(),
  })
  .refine(
    (value) => (value.roles?.length ?? 0) + (value.groups?.length ?? 0) > 0,
    custom("required", "Name at least one role or group"),
  )
  .meta({ description: "Who may see a restricted item: anyone with one of the roles or in one of the groups." });
export type Audience = z.infer<typeof AudienceSchema>;

const VisibilitySchema = z
  .enum(VISIBILITIES)
  .meta({ description: "public: everyone; signed_in: signed-in members; restricted: those the audience names." });

type Visible = { visibility?: Visibility; audience?: Audience | null };

/** An audience goes with restricted and nothing else. */
function checkVisibility(item: Visible, ctx: z.RefinementCtx) {
  const restricted = item.visibility === "restricted";
  if (restricted && !item.audience) {
    ctx.addIssue({ ...custom("required", "A restricted item needs an audience"), path: ["audience"] });
  }
  if (!restricted && item.audience) {
    ctx.addIssue({ ...custom("invalid", "Only a restricted item has an audience"), path: ["audience"] });
  }
}

export const CategoryIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, "Lowercase letters, digits and dashes");

export const CategorySchema = z
  .strictObject({
    id: CategoryIdSchema,
    name: LocalizedTextSchema,
    visibility: VisibilitySchema.default("public"),
    audience: AudienceSchema.optional(),
  })
  .superRefine(checkVisibility);
export type Category = z.infer<typeof CategorySchema>;

/** Its form only: src/services-document.ts knows which names exist. */
const IconSchema = text(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "A Lucide icon's name, such as book-open")
  .meta({ description: "The name of a Lucide icon (https://lucide.dev/icons), such as book-open. Default: link." });

export const ServiceSchema = z
  .strictObject({
    url: ServiceUrlSchema,
    name: LocalizedTextSchema,
    description: LocalizedTextSchema.optional(),
    note: LocalizedTextSchema.optional().meta({ description: "Who may use it or how to get access." }),
    icon: IconSchema.optional(),
    beta: z.boolean().default(false),
    category: CategoryIdSchema.optional().meta({ description: "The id of the category it is listed under." }),
    visibility: VisibilitySchema.default("public"),
    audience: AudienceSchema.optional(),
  })
  .superRefine(checkVisibility);
export type Service = z.infer<typeof ServiceSchema>;

/** Checked by src/services-document.ts. */
export type ServicesDocument = { categories: Category[]; services: Service[] };

const NewsFields = {
  text: LocalizedTextSchema,
  date: z.iso.date().meta({ description: "When it was posted, as YYYY-MM-DD." }),
  url: WebUrlSchema.optional(),
  visibility: VisibilitySchema.default("public"),
  audience: AudienceSchema.optional(),
};

export const NewsInputSchema = z.strictObject(NewsFields).superRefine(checkVisibility);
export type NewsInput = z.infer<typeof NewsInputSchema>;

/** A partial change; null removes url or audience. The result is checked as a whole. */
export const NewsPatchSchema = z.strictObject({
  text: NewsFields.text.optional(),
  date: NewsFields.date.optional(),
  url: WebUrlSchema.nullable().optional(),
  visibility: VisibilitySchema.optional(),
  audience: AudienceSchema.nullable().optional(),
});
export type NewsPatch = z.infer<typeof NewsPatchSchema>;

// ---- Responses ----

export const PublicCategorySchema = z.object({ id: z.string(), name: LocalizedTextSchema });
export const PublicServiceSchema = z.object({
  url: z.string(),
  name: LocalizedTextSchema,
  description: LocalizedTextSchema.optional(),
  note: LocalizedTextSchema.optional(),
  icon: z.string().optional(),
  beta: z.boolean(),
  category: z.string().optional(),
});
export type PublicService = z.infer<typeof PublicServiceSchema>;
export type PublicCategory = z.infer<typeof PublicCategorySchema>;

/** GET /api/v1/services: what the caller may see, in order; only categories with a service. */
export const ServicesResponseSchema = z.object({
  categories: z.array(PublicCategorySchema),
  services: z.array(PublicServiceSchema),
});
export type ServicesResponse = z.infer<typeof ServicesResponseSchema>;

export const PublicNewsSchema = z.object({
  id: z.number().int(),
  text: LocalizedTextSchema,
  date: z.string(),
  url: z.string().optional(),
});
export type PublicNews = z.infer<typeof PublicNewsSchema>;

/** GET /api/v1/news: the newest items the caller may see, newest first. */
export const NewsResponseSchema = z.object({ items: z.array(PublicNewsSchema).max(5) });
export type NewsResponse = z.infer<typeof NewsResponseSchema>;

const AdminVisible = {
  visibility: VisibilitySchema,
  audience: z.object({ roles: z.array(z.string()).optional(), groups: z.array(z.string()).optional() }).optional(),
};

/** GET /api/v1/admin/services: everything, with who may see it. */
export const AdminServicesSchema = z.object({
  version: z
    .number()
    .int()
    .meta({ description: "Read-only; send it back as If-Match. The same as the ETag, which a proxy may weaken." }),
  categories: z.array(z.object({ id: z.string(), name: LocalizedTextSchema, ...AdminVisible })),
  services: z.array(PublicServiceSchema.extend(AdminVisible)),
});
export type AdminServices = z.infer<typeof AdminServicesSchema>;

export const AdminNewsSchema = PublicNewsSchema.extend({
  ...AdminVisible,
  version: z.number().int().meta({ description: "Read-only; send it back as If-Match." }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AdminNews = z.infer<typeof AdminNewsSchema>;

export const AdminNewsListSchema = z.object({
  items: z.array(AdminNewsSchema),
  nextCursor: z.string().nullable(),
});
export type AdminNewsList = z.infer<typeof AdminNewsListSchema>;

/** GET /api/v1/me */
export const MeSchema = z.object({
  sub: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  roles: z.array(z.string()).meta({ description: "The roles this API recognizes that the caller has." }),
  isAdmin: z.boolean().meta({ description: "Passes ADMIN_ROLES: may manage the services and the news." }),
  canEditNews: z.boolean().meta({ description: "Passes ADMIN_ROLES or NEWS_ROLES: may manage the news." }),
  allowed: z.boolean().meta({ description: "Whether the caller passes ALLOWED_ROLES." }),
});
export type Me = z.infer<typeof MeSchema>;

export const ErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

// ---- Errors ----

/** `items[2].name` from ["items", 2, "name"]. */
export function fieldPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((out, part) => {
    if (typeof part === "number") return `${out}[${part}]`;
    return out ? `${out}.${String(part)}` : String(part);
  }, "");
}

type Issue = z.core.$ZodIssue;

function issueFields(issue: Issue, base: readonly PropertyKey[]): FieldError[] {
  const path = [...base, ...issue.path];
  const field = fieldPath(path);
  switch (issue.code) {
    case "unrecognized_keys":
      return issue.keys.map((key) => ({
        field: fieldPath([...path, key]),
        code: "unknown_field",
        message: "Unknown field",
      }));
    case "invalid_type":
      return [{ field, code: issue.input === undefined ? "required" : "invalid", message: issue.message }];
    case "too_small":
      return [
        {
          field,
          code: issue.origin === "string" && issue.minimum === 1 ? "required" : "too_short",
          message: issue.message,
        },
      ];
    case "too_big":
      return [{ field, code: issue.origin === "string" ? "too_long" : "out_of_range", message: issue.message }];
    case "invalid_union": {
      // Report the branch that came closest: the one with the fewest problems.
      const branches = issue.errors.filter((errors) => errors.length > 0);
      if (branches.length === 0) return [{ field, code: "invalid", message: issue.message }];
      const closest = branches.reduce((best, errors) => (errors.length < best.length ? errors : best));
      return closest.flatMap((inner) => issueFields(inner as Issue, path));
    }
    case "custom": {
      const code = (issue.params as { code?: unknown } | undefined)?.code;
      return [{ field, code: typeof code === "string" ? code : "invalid", message: issue.message }];
    }
    default:
      return [{ field, code: "invalid", message: issue.message }];
  }
}

/** The team's details.fields for a failed parse. */
export function fieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.flatMap((issue) => issueFields(issue as Issue, []));
}

// ---- Searching the wiki ----

/** The wiki pages a search found, best first; `total` counts those left out too. */
export const WikiSearchResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      locale: z.string(),
      /** Without the locale and a leading slash. */
      path: z.string(),
      title: z.string(),
      description: z.string(),
    }),
  ),
  total: z.number().int(),
});
export type WikiSearchResponse = z.infer<typeof WikiSearchResponseSchema>;
