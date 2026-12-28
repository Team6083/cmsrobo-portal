// The content API: routes, who may call what, caching and the access log.
// index.ts wires it to the Workers runtime; tests call handle() with their
// own keys and cache.

import type { JWTVerifyGetKey } from "jose";

import {
  NewsInputSchema,
  NewsPatchSchema,
  fieldErrors,
  type AdminNews,
  type Me,
  type NewsInput,
  type ServicesDocument,
} from "../src/content-schema";
import { ServicesDocumentSchema } from "../src/services-document";
import { bearerToken, ExpiredToken, verifyAccessToken, type Viewer } from "./auth";
import { cached, type ContentCache } from "./cache";
import { auditChanges, sameContent } from "./diff";
import { readSettings, readWikiSettings, type Env, type Settings } from "./env";
import {
  HttpError,
  errorResponse,
  etag,
  invalidFields,
  json,
  readBody,
  requestIdOf,
  requireIfMatch,
  versionConflict,
  withCommonHeaders,
} from "./http";
import { createLogger, type Logger } from "./log";
import { clientIp, enforce, readLimiter } from "./rate-limit";
import {
  createNews,
  deleteNews,
  editableNews,
  getNews,
  listNews,
  readLatestNews,
  readMatchingNews,
  readServices,
  replaceServices,
  updateNews,
  type NewsCursor,
  type ServicesSnapshot,
  type StoredNews,
} from "./store";
import { NEWS_SHOWN, visibleNews, visibleServices } from "./visibility";
import { searchWiki } from "./wiki";

export type Deps = {
  /** The keys to check tokens from this issuer with. */
  keysFor: (issuer: string) => JWTVerifyGetKey;
  cache: ContentCache;
};

/** Seconds the unfiltered content stays in the Worker's cache. */
export const SERVICES_CACHE_SECONDS = 15 * 60;
export const NEWS_CACHE_SECONDS = 60;
/** Seconds a wiki search's results are shared by everyone who types the same. */
export const WIKI_CACHE_SECONDS = 60;
/** How many of the newest news items are cached and filtered per caller. */
export const NEWS_CACHED = 50;

const CACHE_CONTROL = {
  services: { anonymous: "public, max-age=3600, stale-while-revalidate=86400", signedIn: "private, max-age=300" },
  news: { anonymous: "public, max-age=60", signedIn: "private, max-age=60" },
};

type Context = {
  request: Request;
  env: Env;
  settings: Settings;
  deps: Deps;
  url: URL;
  params: string[];
  waitUntil: (promise: Promise<unknown>) => void;
  log: Logger;
};

type Handler = (ctx: Context) => Promise<Response>;

type Route = { template: string; pattern: RegExp; methods: Partial<Record<string, Handler>> };

const route = (template: string, methods: Route["methods"]): Route => ({
  template,
  pattern: new RegExp(`^${template.replace(/\{[^}]+\}/g, "([1-9][0-9]{0,14})")}$`),
  methods,
});

// ---- Callers ----

/**
 * The caller, if a token came with the request; a bad token is 401 and counts
 * toward its limit. An expired one doesn't: a room of laptops behind one IP
 * resuming after a break would otherwise get 429 and never renew.
 */
async function optionalViewer(ctx: Context): Promise<Viewer | undefined> {
  const token = bearerToken(ctx.request);
  if (token === undefined) return undefined;
  try {
    return await verifyAccessToken(token, ctx.settings, ctx.deps.keysFor(ctx.settings.issuer));
  } catch (error) {
    if (error instanceof HttpError && error.status === 401 && !(error instanceof ExpiredToken)) {
      await enforce(ctx.env.PORTAL_RL_BAD_TOKEN, clientIp(ctx.request));
    }
    throw error;
  }
}

async function requireViewer(ctx: Context): Promise<Viewer> {
  const viewer = await optionalViewer(ctx);
  if (!viewer) throw new HttpError(401, "unauthenticated", "Sign in to use this");
  return viewer;
}

/** Someone allowed to; for writes, also counted against the per-user write limit. */
async function requireRole(ctx: Context, allowed: (viewer: Viewer) => boolean, message: string): Promise<Viewer> {
  const viewer = await requireViewer(ctx);
  if (!allowed(viewer)) throw new HttpError(403, "forbidden", message);
  if (ctx.request.method !== "GET" && ctx.request.method !== "HEAD") {
    await enforce(ctx.env.PORTAL_RL_WRITE, viewer.sub);
  }
  return viewer;
}

/** ADMIN_ROLES: the services and categories. */
const requireAdmin = (ctx: Context) =>
  requireRole(ctx, (viewer) => viewer.isAdmin, "Only admins can manage the home page's services");

/** ADMIN_ROLES or NEWS_ROLES: the news. */
const requireNewsEditor = (ctx: Context) =>
  requireRole(ctx, (viewer) => viewer.canEditNews, "Only admins and news editors can manage the news");

const cf = (request: Request) => (request as Request & { cf?: { country?: string } }).cf;

// ---- Reading for the home page ----

/** Renamed when what is cached changes shape, so a new version never reads an old one's copy. */
const SERVICES_CACHE = "services-lucide";

const loadServices = (ctx: Context) =>
  cached(ctx.deps.cache, SERVICES_CACHE, ctx.url.origin, SERVICES_CACHE_SECONDS, () => readServices(ctx.env.DB), ctx.waitUntil);

const loadLatestNews = (ctx: Context) =>
  cached(ctx.deps.cache, "news", ctx.url.origin, NEWS_CACHE_SECONDS, () => readLatestNews(ctx.env.DB, NEWS_CACHED), ctx.waitUntil);

const homeHeaders = (kind: "services" | "news", viewer: Viewer | undefined) => ({
  "Cache-Control": viewer ? CACHE_CONTROL[kind].signedIn : CACHE_CONTROL[kind].anonymous,
  // Responses differ by token: never reuse one person's (or no one's) for another.
  Vary: "Authorization",
});

/** A page from before Lucide names doesn't say so; its icon names mean other pictures. */
const usesLucideIcons = (ctx: Context) => ctx.url.searchParams.get("icons") === "lucide";

const getServices: Handler = async (ctx) => {
  await enforce(readLimiter(ctx.env, "services", cf(ctx.request)?.country), clientIp(ctx.request));
  const viewer = await optionalViewer(ctx);
  const snapshot = await loadServices(ctx);
  return json(visibleServices(snapshot, viewer, usesLucideIcons(ctx)), { headers: homeHeaders("services", viewer) });
};

const getHomeNews: Handler = async (ctx) => {
  await enforce(readLimiter(ctx.env, "news", cf(ctx.request)?.country), clientIp(ctx.request));
  const viewer = await optionalViewer(ctx);
  const items = await loadLatestNews(ctx);
  let news = visibleNews(items, viewer);
  if (items.length === NEWS_CACHED && news.items.length < NEWS_SHOWN) {
    // Use a single fresh snapshot instead of mixing cached and current rows.
    news = visibleNews(await readMatchingNews(ctx.env.DB, viewer, NEWS_SHOWN), viewer);
  }
  return json(news, { headers: homeHeaders("news", viewer) });
};

const getMe: Handler = async (ctx) => {
  const viewer = await requireViewer(ctx);
  const known = new Set([...ctx.settings.adminRoles, ...ctx.settings.newsRoles, ...ctx.settings.allowedRoles]);
  const me: Me = {
    sub: viewer.sub,
    name: viewer.name,
    email: viewer.email,
    roles: viewer.roles.filter((role) => known.has(role)),
    isAdmin: viewer.isAdmin,
    canEditNews: viewer.canEditNews,
    allowed: viewer.allowed,
  };
  return json(me, { headers: { "Cache-Control": "private, no-store" } });
};

// ---- Searching the wiki ----

const QUERY_MAX = 200;

const getWikiSearch: Handler = async (ctx) => {
  const viewer = await requireViewer(ctx);
  // The key finds what any member may read, so only members may ask.
  if (!viewer.allowed) throw new HttpError(403, "forbidden", "Only members can search the wiki");
  await enforce(ctx.env.PORTAL_RL_SEARCH, viewer.sub);
  const query = (ctx.url.searchParams.get("q") ?? "").trim();
  if (query === "" || query.length > QUERY_MAX) {
    throw invalidFields([{ field: "q", code: "out_of_range", message: `Between 1 and ${QUERY_MAX} characters` }]);
  }
  const read = readWikiSettings(ctx.env);
  if ("issues" in read) {
    ctx.log("error", "config_error", { issues: read.issues });
    throw new HttpError(503, "wiki_not_configured", "The wiki search is not set up");
  }
  const found = await cached(
    ctx.deps.cache,
    `wiki-search?${new URLSearchParams({ q: query })}`,
    ctx.url.origin,
    WIKI_CACHE_SECONDS,
    () => searchWiki(read.wiki, query, ctx.log),
    ctx.waitUntil,
  );
  return json(found, { headers: { "Cache-Control": "private, no-store" } });
};

// ---- Managing services ----

const documentOf = ({ categories, services }: ServicesSnapshot): ServicesDocument => ({ categories, services });

// no-transform: Cloudflare weakens a strong ETag when it compresses a
// response, and a weak If-Match is 412; the body carries the version too.
const adminHeaders = (version: number) => ({ "Cache-Control": "no-store, no-transform", ETag: etag(version) });

const adminServices = (doc: ServicesDocument, version: number) => ({ version, ...doc });

const adminGetServices: Handler = async (ctx) => {
  await requireAdmin(ctx);
  const snapshot = await readServices(ctx.env.DB);
  return json(adminServices(documentOf(snapshot), snapshot.version), { headers: adminHeaders(snapshot.version) });
};

const adminPutServices: Handler = async (ctx) => {
  const viewer = await requireAdmin(ctx);
  // If-Match alone doesn't stop an older page: it may have read the current
  // version during a deploy or a rollback. A code of its own, so that page
  // shows the message.
  if (!usesLucideIcons(ctx)) {
    throw new HttpError(400, "reload_required", "The portal has been updated: reload the page, then make the change again");
  }
  const expected = requireIfMatch(ctx.request);
  const doc = await readBody(ctx.request, ServicesDocumentSchema);
  const current = await readServices(ctx.env.DB);
  if (current.version !== expected) throw versionConflict(current.version);
  const before = documentOf(current);
  if (sameContent(before, doc)) {
    return json(adminServices(before, current.version), { headers: adminHeaders(current.version) });
  }

  const version = await replaceServices(ctx.env.DB, doc, expected, viewer.sub, auditChanges(before, doc));
  if (version === undefined) throw versionConflict((await readServices(ctx.env.DB)).version);
  await ctx.deps.cache.delete(SERVICES_CACHE, ctx.url.origin).catch(() => {});
  ctx.log("info", "services_replaced", { actor: viewer.sub, version });
  return json(adminServices(doc, version), { headers: adminHeaders(version) });
};

// ---- Managing news ----

const NEWS_PAGE_DEFAULT = 50;
const NEWS_PAGE_MAX = 100;

function pageLimit(url: URL): number {
  const raw = url.searchParams.get("limit");
  if (raw === null) return NEWS_PAGE_DEFAULT;
  const limit = Number(raw);
  if (!/^\d+$/.test(raw) || limit < 1) {
    throw invalidFields([{ field: "limit", code: "out_of_range", message: "A whole number of at least 1" }]);
  }
  return Math.min(limit, NEWS_PAGE_MAX);
}

const encodeCursor = (cursor: NewsCursor) =>
  btoa(JSON.stringify([cursor.date, cursor.id])).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function decodeCursor(raw: string | null): NewsCursor | undefined {
  if (raw === null || raw === "") return undefined;
  try {
    const [date, id] = JSON.parse(atob(raw.replace(/-/g, "+").replace(/_/g, "/"))) as unknown[];
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isSafeInteger(id)) {
      return { date, id: id as number };
    }
  } catch {
    // Reported below.
  }
  throw invalidFields([{ field: "cursor", code: "invalid", message: "Use the nextCursor a previous page gave" }]);
}

const adminNews = (item: StoredNews): AdminNews => item;

const adminListNews: Handler = async (ctx) => {
  await requireNewsEditor(ctx);
  const limit = pageLimit(ctx.url);
  const page = await listNews(ctx.env.DB, limit, decodeCursor(ctx.url.searchParams.get("cursor")));
  return json(
    { items: page.items.map(adminNews), nextCursor: page.next ? encodeCursor(page.next) : null },
    { headers: { "Cache-Control": "no-store" } },
  );
};

const newsNotFound = () => new HttpError(404, "not_found", "No such news item");

async function existingNews(ctx: Context): Promise<StoredNews> {
  const item = await getNews(ctx.env.DB, Number(ctx.params[0]));
  if (!item) throw newsNotFound();
  return item;
}

/** After a write that changed nothing: gone (404) or changed meanwhile (412). */
async function lostRace(ctx: Context): Promise<never> {
  const now = await getNews(ctx.env.DB, Number(ctx.params[0]));
  if (!now) throw newsNotFound();
  throw versionConflict(now.version);
}

const adminGetNews: Handler = async (ctx) => {
  await requireNewsEditor(ctx);
  const item = await existingNews(ctx);
  return json(adminNews(item), { headers: adminHeaders(item.version) });
};

const adminCreateNews: Handler = async (ctx) => {
  const viewer = await requireNewsEditor(ctx);
  const input = await readBody(ctx.request, NewsInputSchema);
  const item = await createNews(ctx.env.DB, input, viewer.sub);
  await ctx.deps.cache.delete("news", ctx.url.origin).catch(() => {});
  ctx.log("info", "news_created", { actor: viewer.sub, newsId: item.id });
  return json(adminNews(item), {
    status: 201,
    headers: { ...adminHeaders(item.version), Location: `/api/v1/admin/news/${item.id}` },
  });
};

const adminPatchNews: Handler = async (ctx) => {
  const viewer = await requireNewsEditor(ctx);
  const expected = requireIfMatch(ctx.request);
  const patch = await readBody(ctx.request, NewsPatchSchema);
  const before = await existingNews(ctx);
  if (before.version !== expected) throw versionConflict(before.version);

  const merged: Record<string, unknown> = { ...editableNews(before) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete merged[key];
    else if (value !== undefined) merged[key] = value;
  }
  const result = NewsInputSchema.safeParse(merged);
  if (!result.success) throw invalidFields(fieldErrors(result.error));
  const next: NewsInput = result.data;
  if (sameContent(editableNews(before), editableNews(next))) {
    return json(adminNews(before), { headers: adminHeaders(before.version) });
  }

  const item = (await updateNews(ctx.env.DB, before, next, viewer.sub)) ?? (await lostRace(ctx));
  await ctx.deps.cache.delete("news", ctx.url.origin).catch(() => {});
  ctx.log("info", "news_updated", { actor: viewer.sub, newsId: item.id });
  return json(adminNews(item), { headers: adminHeaders(item.version) });
};

const adminDeleteNews: Handler = async (ctx) => {
  const viewer = await requireNewsEditor(ctx);
  const expected = requireIfMatch(ctx.request);
  const before = await existingNews(ctx);
  if (before.version !== expected) throw versionConflict(before.version);
  if (!(await deleteNews(ctx.env.DB, before, viewer.sub))) await lostRace(ctx);
  await ctx.deps.cache.delete("news", ctx.url.origin).catch(() => {});
  ctx.log("info", "news_deleted", { actor: viewer.sub, newsId: before.id });
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
};

export const ROUTES: Route[] = [
  route("/api/v1/services", { GET: getServices }),
  route("/api/v1/news", { GET: getHomeNews }),
  route("/api/v1/me", { GET: getMe }),
  route("/api/v1/search/wiki", { GET: getWikiSearch }),
  route("/api/v1/admin/services", { GET: adminGetServices, PUT: adminPutServices }),
  route("/api/v1/admin/news", { GET: adminListNews, POST: adminCreateNews }),
  route("/api/v1/admin/news/{id}", { GET: adminGetNews, PATCH: adminPatchNews, DELETE: adminDeleteNews }),
];

function match(pathname: string): { route: Route; params: string[] } | undefined {
  for (const candidate of ROUTES) {
    const found = candidate.pattern.exec(pathname);
    if (found) return { route: candidate, params: found.slice(1) };
  }
  return undefined;
}

/** Answers one /api/ request. */
export async function handle(
  request: Request,
  env: Env,
  waitUntil: (promise: Promise<unknown>) => void,
  deps: Deps,
): Promise<Response> {
  const started = Date.now();
  const requestId = requestIdOf(request);
  const url = new URL(request.url);
  const read = readSettings(env);
  const settings = "settings" in read ? read.settings : undefined;
  const log = createLogger(settings?.logLevel ?? "info", { request_id: requestId });
  const found = match(url.pathname);
  const template = found?.route.template ?? "unmatched";

  let response: Response;
  try {
    if (!settings) {
      log("error", "config_error", { issues: "issues" in read ? read.issues : [] });
      throw new HttpError(500, "config_error", "The server is not configured");
    }
    if (!found) throw new HttpError(404, "not_found", "No such API");
    const method = request.method === "HEAD" ? "GET" : request.method;
    const handler = found.route.methods[method];
    if (!handler) {
      const allowed = Object.keys(found.route.methods);
      if (allowed.includes("GET")) allowed.push("HEAD");
      throw new HttpError(405, "method_not_allowed", "Method not allowed", undefined, { Allow: allowed.join(", ") });
    }
    response = await handler({ request, env, settings, deps, url, params: found.params, waitUntil, log });
    if (request.method === "HEAD") response = new Response(null, response);
  } catch (error) {
    if (error instanceof HttpError) {
      response = errorResponse(error);
    } else {
      log("error", "internal_error", { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
      response = errorResponse(new HttpError(500, "internal_error", "Something went wrong"));
    }
  }

  const out = withCommonHeaders(response, {
    requestId,
    version: settings?.version ?? env.APP_VERSION ?? "dev",
    commit: settings?.commit ?? env.APP_COMMIT ?? "unknown",
  });
  log("info", "http_request", {
    method: request.method,
    route: template,
    status: out.status,
    duration_ms: Math.round(Date.now() - started),
  });
  return out;
}
