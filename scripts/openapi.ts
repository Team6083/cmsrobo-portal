// Writes api/openapi.yaml (OpenAPI 3.1) from the zod schemas in
// src/content-schema.ts and src/services-document.ts, which the Worker validates with. CI runs this and
// fails when the committed file differs: run `npm run openapi` after changing
// the API.
//
//   node scripts/openapi.ts            write api/openapi.yaml
//   node scripts/openapi.ts --check    exit 1 if it is out of date

import { readFileSync, writeFileSync } from "node:fs";

import { stringify } from "yaml";
import { z } from "zod";

import {
  AdminNewsListSchema,
  AdminNewsSchema,
  AdminServicesSchema,
  ErrorSchema,
  MeSchema,
  NewsInputSchema,
  NewsPatchSchema,
  NewsResponseSchema,
  ServicesResponseSchema,
  WikiSearchResponseSchema,
} from "../src/content-schema.ts";
import { ServicesDocumentSchema } from "../src/services-document.ts";

const FILE = "api/openapi.yaml";

function schema(zodSchema: z.ZodType, io: "input" | "output") {
  const json = z.toJSONSchema(zodSchema, {
    target: "draft-2020-12",
    io,
    unrepresentable: "any",
  }) as Record<string, unknown>;
  // OpenAPI 3.1 sets the dialect for the whole document.
  delete json.$schema;
  return json;
}

const components = {
  ServicesResponse: schema(ServicesResponseSchema, "output"),
  NewsResponse: schema(NewsResponseSchema, "output"),
  Me: schema(MeSchema, "output"),
  WikiSearchResponse: schema(WikiSearchResponseSchema, "output"),
  AdminServices: schema(AdminServicesSchema, "output"),
  ServicesDocument: schema(ServicesDocumentSchema, "input"),
  AdminNews: schema(AdminNewsSchema, "output"),
  AdminNewsList: schema(AdminNewsListSchema, "output"),
  NewsInput: schema(NewsInputSchema, "input"),
  NewsPatch: schema(NewsPatchSchema, "input"),
  Error: schema(ErrorSchema, "output"),
};

const ref = (name: keyof typeof components) => ({ $ref: `#/components/schemas/${name}` });
const body = (name: keyof typeof components) => ({ content: { "application/json": { schema: ref(name) } } });

const COMMON_HEADERS = {
  "X-App-Version": { $ref: "#/components/headers/X-App-Version" },
  "X-App-Commit": { $ref: "#/components/headers/X-App-Commit" },
  "X-Request-ID": { $ref: "#/components/headers/X-Request-ID" },
};
const ETAG = { ETag: { $ref: "#/components/headers/ETag" } };

const ok = (description: string, name: keyof typeof components, headers: Record<string, unknown> = {}) => ({
  description,
  headers: { ...COMMON_HEADERS, ...headers },
  ...body(name),
});

const error = (description: string) => ({ $ref: `#/components/responses/${description}` });

const ERRORS: Record<string, string> = {
  BadRequest: "invalid_request: details.fields lists each problem as {field, code, message}. reload_required: see PUT /admin/services.",
  Unauthenticated: "unauthenticated: the access token is missing, invalid or expired.",
  Forbidden: "forbidden: the caller lacks the role this needs (ADMIN_ROLES; for GET /search/wiki, ALLOWED_ROLES).",
  NotFound: "not_found",
  PreconditionFailed: "version_conflict: If-Match names a weak or stale ETag; ETag gives the current one.",
  PayloadTooLarge: "payload_too_large: the body is over 1 MiB.",
  PreconditionRequired: "if_match_required: send If-Match with the ETag you read (* does not count).",
  TooManyRequests: "rate_limited: try again after Retry-After seconds.",
  ServiceUnavailable: "upstream_unavailable: no key from the identity provider to check the token with, or the wiki can't be searched. wiki_not_configured: see GET /search/wiki.",
};

const IF_MATCH = {
  name: "If-Match",
  in: "header",
  required: true,
  description: 'The strong ETag from your last read, such as "3".',
  schema: { type: "string" },
};

const ADMIN = [{ bearer: [] }];

const document = {
  openapi: "3.1.0",
  info: {
    title: "Portal content API",
    version: "1.0.0",
    description: [
      "The home page's services, categories and news, and who may see each.",
      "",
      "GET /services and GET /news work with or without a token: without one they give public items;",
      "with one, what the token's roles and groups may see. A token that fails the check is 401, never",
      "a fall-back to public items. Everything under /admin needs a token with an ADMIN_ROLES role.",
      "",
      "Every error is {\"error\": {\"code\", \"message\", \"details\"?}}.",
    ].join("\n"),
  },
  servers: [{ url: "/api/v1" }],
  paths: {
    "/services": {
      get: {
        summary: "The services and categories the caller may see",
        parameters: [
          {
            name: "icons",
            in: "query",
            description:
              "Send lucide to get each icon's Lucide name. Without it, icon is one of the portal's twelve older names, or left out when none fits; for pages loaded before Lucide names.",
            schema: { type: "string", enum: ["lucide"] },
          },
        ],
        security: [{}, { bearer: [] }],
        responses: {
          200: ok(
            "Cache-Control: public, max-age=3600, stale-while-revalidate=86400 without a token; private, max-age=300 with one. Vary: Authorization.",
            "ServicesResponse",
          ),
          401: error("Unauthenticated"),
          429: error("TooManyRequests"),
          503: error("ServiceUnavailable"),
        },
      },
    },
    "/news": {
      get: {
        summary: "The newest five news items the caller may see",
        security: [{}, { bearer: [] }],
        responses: {
          200: ok("Cache-Control: public, max-age=60 without a token; private, max-age=60 with one.", "NewsResponse"),
          401: error("Unauthenticated"),
          429: error("TooManyRequests"),
          503: error("ServiceUnavailable"),
        },
      },
    },
    "/me": {
      get: {
        summary: "Who the caller is, as this API sees them",
        security: ADMIN,
        responses: { 200: ok("The caller", "Me"), 401: error("Unauthenticated") },
      },
    },
    "/search/wiki": {
      get: {
        summary: "The team wiki's pages that match, best first",
        description:
          "At most five, with how many match in all. For signed-in callers who pass ALLOWED_ROLES. Everyone gets the same pages: those the Worker's own wiki key (WIKI_API_KEY) may read. 503 wiki_not_configured until WIKI_URL, WIKI_SITE_ID and WIKI_API_KEY are all set.",
        security: ADMIN,
        parameters: [
          {
            name: "q",
            in: "query",
            required: true,
            description: "What to look for; spaces around it are dropped.",
            schema: { type: "string", minLength: 1, maxLength: 200 },
          },
        ],
        responses: {
          200: ok("The pages. Cache-Control: private, no-store.", "WikiSearchResponse"),
          400: error("BadRequest"),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
          429: error("TooManyRequests"),
          503: error("ServiceUnavailable"),
        },
      },
    },
    "/admin/services": {
      get: {
        summary: "Every category and service, with who may see it",
        security: ADMIN,
        responses: {
          200: ok("The whole list; ETag is its version", "AdminServices", ETAG),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
        },
      },
      put: {
        summary: "Replace every category and service",
        description: "A change that changes nothing writes nothing and keeps the ETag.",
        security: ADMIN,
        parameters: [
          IF_MATCH,
          {
            name: "icons",
            in: "query",
            required: true,
            description:
              "Says the icons are Lucide names. Without it the answer is 400 reload_required: a page from before Lucide names may mean other pictures by the same names.",
            schema: { type: "string", enum: ["lucide"] },
          },
        ],
        requestBody: { required: true, ...body("ServicesDocument") },
        responses: {
          200: ok("The list as stored, with the new ETag", "AdminServices", ETAG),
          400: error("BadRequest"),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
          412: error("PreconditionFailed"),
          413: error("PayloadTooLarge"),
          428: error("PreconditionRequired"),
          429: error("TooManyRequests"),
        },
      },
    },
    "/admin/news": {
      get: {
        summary: "Every news item, newest first, a page at a time",
        security: ADMIN,
        parameters: [
          {
            name: "limit",
            in: "query",
            description: "Items per page: default 50, at most 100 (larger values are capped).",
            schema: { type: "integer", minimum: 1, default: 50 },
          },
          { name: "cursor", in: "query", description: "nextCursor from the previous page.", schema: { type: "string" } },
        ],
        responses: {
          200: ok("One page", "AdminNewsList"),
          400: error("BadRequest"),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
        },
      },
      post: {
        summary: "Add a news item",
        security: ADMIN,
        requestBody: { required: true, ...body("NewsInput") },
        responses: {
          201: ok("The new item; Location names it", "AdminNews", {
            ...ETAG,
            Location: { schema: { type: "string" } },
          }),
          400: error("BadRequest"),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
          413: error("PayloadTooLarge"),
          429: error("TooManyRequests"),
        },
      },
    },
    "/admin/news/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } }],
      get: {
        summary: "One news item",
        security: ADMIN,
        responses: {
          200: ok("The item", "AdminNews", ETAG),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
          404: error("NotFound"),
        },
      },
      patch: {
        summary: "Change a news item",
        description: "null removes url or audience. The result is checked as a whole.",
        security: ADMIN,
        parameters: [IF_MATCH],
        requestBody: { required: true, ...body("NewsPatch") },
        responses: {
          200: ok("The item as stored, with the new ETag", "AdminNews", ETAG),
          400: error("BadRequest"),
          401: error("Unauthenticated"),
          403: error("Forbidden"),
          404: error("NotFound"),
          412: error("PreconditionFailed"),
          413: error("PayloadTooLarge"),
          428: error("PreconditionRequired"),
          429: error("TooManyRequests"),
        },
      },
      delete: {
        summary: "Delete a news item",
        security: ADMIN,
        parameters: [IF_MATCH],
        responses: {
          204: { description: "Deleted", headers: COMMON_HEADERS },
          401: error("Unauthenticated"),
          403: error("Forbidden"),
          404: error("NotFound"),
          412: error("PreconditionFailed"),
          428: error("PreconditionRequired"),
          429: error("TooManyRequests"),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearer: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "A Keycloak access token whose aud includes the API's audience (OIDC_AUDIENCE).",
      },
    },
    headers: {
      "X-App-Version": { schema: { type: "string" }, description: "The API's version." },
      "X-App-Commit": { schema: { type: "string" }, description: "The API's commit." },
      "X-Request-ID": { schema: { type: "string" }, description: "The caller's X-Request-ID, or a new one." },
      ETag: { schema: { type: "string" }, description: 'The strong version tag, such as "3".' },
    },
    responses: Object.fromEntries(
      Object.entries(ERRORS).map(([name, description]) => [
        name,
        { description, headers: COMMON_HEADERS, ...body("Error") },
      ]),
    ),
    schemas: components,
  },
};

const text = `# Generated by scripts/openapi.ts from src/content-schema.ts; do not edit.\n${stringify(document, { lineWidth: 0 })}`;

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(FILE, "utf8");
  } catch {
    // Missing counts as out of date.
  }
  if (current !== text) {
    console.error(`${FILE} is out of date: run npm run openapi and commit it`);
    process.exit(1);
  }
} else {
  writeFileSync(FILE, text);
  console.log(`openapi: wrote ${FILE}`);
}
