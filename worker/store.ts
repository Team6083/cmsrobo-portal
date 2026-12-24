// Reads and writes the content in D1. Text fields and audiences are stored as
// JSON text. Every write and its audit record go in one batch (a transaction),
// and each batch is a handful of statements whatever the number of rows, to
// stay inside D1's limit on queries per invocation.

import type {
  Audience,
  Category,
  LocalizedText,
  NewsInput,
  Service,
  ServicesDocument,
  Visibility,
} from "../src/content-schema";
import { lucideFromOld, oldFromLucide } from "../src/old-icons";
import type { Viewer } from "./auth";
import { auditChanges, type Change } from "./diff";

export type ServicesSnapshot = ServicesDocument & { version: number };

export type StoredNews = {
  id: number;
  text: LocalizedText;
  date: string;
  url?: string;
  visibility: Visibility;
  audience?: Audience;
  version: number;
  createdAt: string;
  updatedAt: string;
};

type CategoryRow = { id: string; name: string; visibility: Visibility; audience: string | null };
type ServiceRow = {
  url: string;
  name: string;
  description: string | null;
  note: string | null;
  icon: string | null;
  lucide_icon: string | null;
  beta: number;
  category_id: string | null;
  visibility: Visibility;
  audience: string | null;
};
type NewsRow = {
  id: number;
  text: string;
  date: string;
  url: string | null;
  visibility: Visibility;
  audience: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

const parse = <T>(value: string | null): T | undefined => (value === null ? undefined : (JSON.parse(value) as T));
const stringify = (value: unknown) => (value === undefined || value === null ? null : JSON.stringify(value));

/** Only the keys that are set, so stored items compare equal to parsed input. */
function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

function toCategory(row: CategoryRow): Category {
  return compact({
    id: row.id,
    name: parse<LocalizedText>(row.name)!,
    visibility: row.visibility,
    audience: parse<Audience>(row.audience),
  });
}

function toService(row: ServiceRow): Service {
  return compact({
    url: row.url,
    name: parse<LocalizedText>(row.name)!,
    description: parse<LocalizedText>(row.description),
    note: parse<LocalizedText>(row.note),
    // Written by code from before lucide_icon, a row has only the old name.
    icon: row.lucide_icon ?? (row.icon === null ? undefined : lucideFromOld(row.icon)),
    beta: row.beta === 1,
    category: row.category_id ?? undefined,
    visibility: row.visibility,
    audience: parse<Audience>(row.audience),
  });
}

function toNews(row: NewsRow): StoredNews {
  return compact({
    id: row.id,
    text: parse<LocalizedText>(row.text)!,
    date: row.date,
    url: row.url ?? undefined,
    visibility: row.visibility,
    audience: parse<Audience>(row.audience),
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

export async function readServices(db: D1Database): Promise<ServicesSnapshot> {
  const [version, categories, services] = await db.batch([
    db.prepare("SELECT version FROM services_version WHERE id = 1"),
    db.prepare("SELECT id, name, visibility, audience FROM categories ORDER BY position"),
    db.prepare(
      "SELECT url, name, description, note, icon, lucide_icon, beta, category_id, visibility, audience FROM services ORDER BY position",
    ),
  ]);
  return {
    version: (version.results[0] as { version: number } | undefined)?.version ?? 1,
    categories: (categories.results as CategoryRow[]).map(toCategory),
    services: (services.results as ServiceRow[]).map(toService),
  };
}

const IF_OURS = "EXISTS (SELECT 1 FROM services_version WHERE id = 1 AND write_id = ?1)";

/**
 * Replaces every category and service if the version is still `expected`;
 * returns the new version, or undefined when someone else wrote first.
 */
export async function replaceServices(
  db: D1Database,
  doc: ServicesDocument,
  expected: number,
  actor: string,
  changes: Change[],
): Promise<number | undefined> {
  const writeId = crypto.randomUUID();
  const now = new Date().toISOString();
  const categories = doc.categories.map((category) => ({
    id: category.id,
    name: stringify(category.name),
    visibility: category.visibility,
    audience: stringify(category.audience),
  }));
  const services = doc.services.map((service) => ({
    url: service.url,
    name: stringify(service.name),
    description: stringify(service.description),
    note: stringify(service.note),
    icon: (service.icon && oldFromLucide(service.icon)) ?? null,
    lucideIcon: service.icon ?? null,
    beta: service.beta ? 1 : 0,
    category: service.category ?? null,
    visibility: service.visibility,
    audience: stringify(service.audience),
  }));
  const [bump] = await db.batch([
    db
      .prepare("UPDATE services_version SET version = version + 1, write_id = ?1 WHERE id = 1 AND version = ?2")
      .bind(writeId, expected),
    db.prepare(`DELETE FROM services WHERE ${IF_OURS}`).bind(writeId),
    db.prepare(`DELETE FROM categories WHERE ${IF_OURS}`).bind(writeId),
    db
      .prepare(
        `INSERT INTO categories (id, name, position, visibility, audience)
         SELECT json_extract(value, '$.id'), json_extract(value, '$.name'), CAST(key AS INTEGER),
                json_extract(value, '$.visibility'), json_extract(value, '$.audience')
         FROM json_each(?2) WHERE ${IF_OURS}`,
      )
      .bind(writeId, JSON.stringify(categories)),
    db
      .prepare(
        `INSERT INTO services (url, name, description, note, icon, lucide_icon, beta, category_id, position, visibility, audience)
         SELECT json_extract(value, '$.url'), json_extract(value, '$.name'), json_extract(value, '$.description'),
                json_extract(value, '$.note'), json_extract(value, '$.icon'),
                json_extract(value, '$.lucideIcon'), json_extract(value, '$.beta'),
                json_extract(value, '$.category'), CAST(key AS INTEGER),
                json_extract(value, '$.visibility'), json_extract(value, '$.audience')
         FROM json_each(?2) WHERE ${IF_OURS}`,
      )
      .bind(writeId, JSON.stringify(services)),
    db
      .prepare(
        `INSERT INTO audit_log (actor, action, objectType, objectId, at, changes)
         SELECT ?2, 'replace', 'services', NULL, ?3, ?4 WHERE ${IF_OURS}`,
      )
      .bind(writeId, actor, now, JSON.stringify(changes)),
  ]);
  return bump.meta.changes === 1 ? expected + 1 : undefined;
}

const NEWS_COLUMNS = "id, text, date, url, visibility, audience, version, created_at, updated_at";

/** The newest items, newest first. */
export async function readLatestNews(db: D1Database, limit: number): Promise<StoredNews[]> {
  const { results } = await db
    .prepare(`SELECT ${NEWS_COLUMNS} FROM news ORDER BY date DESC, id DESC LIMIT ?1`)
    .bind(limit)
    .all<NewsRow>();
  return results.map(toNews);
}

/**
 * When the shared cache has too few matches, search the full feed in one
 * query, even if thousands of hidden rows precede the first match. Mirror
 * canSee here to apply LIMIT after filtering. visibleNews checks again
 * before returning any rows. Admins always see the entire cached page.
 */
export async function readMatchingNews(db: D1Database, viewer: Viewer | undefined, limit: number): Promise<StoredNews[]> {
  if (viewer?.isAdmin) return readLatestNews(db, limit);
  const { results } = await db
    .prepare(
      `SELECT ${NEWS_COLUMNS} FROM news
       WHERE visibility = 'public' OR (?1 AND (
         visibility = 'signed_in' OR (visibility = 'restricted' AND (
           EXISTS (SELECT 1 FROM json_each(news.audience, '$.roles') wanted
                   JOIN json_each(?2) held ON held.value = wanted.value)
           OR EXISTS (SELECT 1 FROM json_each(news.audience, '$.groups') wanted
                      JOIN json_each(?3) held ON held.value = wanted.value
                        OR instr(held.value, wanted.value || '/') = 1)
         ))
       ))
       ORDER BY date DESC, id DESC LIMIT ?4`,
    )
    .bind(viewer?.allowed ? 1 : 0, JSON.stringify(viewer?.roles ?? []), JSON.stringify(viewer?.groups ?? []), limit)
    .all<NewsRow>();
  return results.map(toNews);
}

export type NewsCursor = { date: string; id: number };

/** One page, newest first, after the cursor; nextCursor when there is more. */
export async function listNews(
  db: D1Database,
  limit: number,
  after?: NewsCursor,
): Promise<{ items: StoredNews[]; next?: NewsCursor }> {
  const statement = after
    ? db
        .prepare(
          `SELECT ${NEWS_COLUMNS} FROM news WHERE date < ?1 OR (date = ?1 AND id < ?2)
           ORDER BY date DESC, id DESC LIMIT ?3`,
        )
        .bind(after.date, after.id, limit + 1)
    : db.prepare(`SELECT ${NEWS_COLUMNS} FROM news ORDER BY date DESC, id DESC LIMIT ?1`).bind(limit + 1);
  const rows = (await statement.all<NewsRow>()).results.map(toNews);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items, next: rows.length > limit && last ? { date: last.date, id: last.id } : undefined };
}

export async function getNews(db: D1Database, id: number): Promise<StoredNews | undefined> {
  const row = await db.prepare(`SELECT ${NEWS_COLUMNS} FROM news WHERE id = ?1`).bind(id).first<NewsRow>();
  return row ? toNews(row) : undefined;
}

const newsValues = (item: NewsInput) => [
  stringify(item.text),
  item.date,
  item.url ?? null,
  item.visibility,
  stringify(item.audience),
];

/** The fields of a news item that people edit, as stored and as compared. */
export const editableNews = (item: StoredNews | NewsInput): NewsInput =>
  compact({
    text: item.text,
    date: item.date,
    url: item.url,
    visibility: item.visibility,
    audience: item.audience,
  });

export async function createNews(db: D1Database, item: NewsInput, actor: string): Promise<StoredNews> {
  const now = new Date().toISOString();
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO news (text, date, url, visibility, audience, version, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6) RETURNING ${NEWS_COLUMNS}`,
      )
      .bind(...newsValues(item), now),
    db
      .prepare(
        `INSERT INTO audit_log (actor, action, objectType, objectId, at, changes)
         VALUES (?1, 'create', 'news', CAST(last_insert_rowid() AS TEXT), ?2, ?3)`,
      )
      .bind(actor, now, JSON.stringify(auditChanges({}, editableNews(item)))),
  ]);
  return toNews(inserted.results[0] as NewsRow);
}

/** The audit insert right after a write runs only if that write changed a row. */
const AUDIT_IF_CHANGED = `INSERT INTO audit_log (actor, action, objectType, objectId, at, changes)
  SELECT ?1, ?2, 'news', ?3, ?4, ?5 WHERE changes() > 0`;

/** The updated item, or undefined when its version is no longer `expected` (or it is gone). */
export async function updateNews(
  db: D1Database,
  before: StoredNews,
  item: NewsInput,
  actor: string,
): Promise<StoredNews | undefined> {
  const now = new Date().toISOString();
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE news SET text = ?1, date = ?2, url = ?3, visibility = ?4, audience = ?5,
           version = version + 1, updated_at = ?6
         WHERE id = ?7 AND version = ?8 RETURNING ${NEWS_COLUMNS}`,
      )
      .bind(...newsValues(item), now, before.id, before.version),
    db
      .prepare(AUDIT_IF_CHANGED)
      .bind(
        actor,
        "update",
        String(before.id),
        now,
        JSON.stringify(auditChanges(editableNews(before), editableNews(item))),
      ),
  ]);
  const row = updated.results[0] as NewsRow | undefined;
  return row ? toNews(row) : undefined;
}

/** Whether it was deleted; false when its version is no longer the one read (or it is gone). */
export async function deleteNews(db: D1Database, before: StoredNews, actor: string): Promise<boolean> {
  const now = new Date().toISOString();
  const [deleted] = await db.batch([
    db.prepare("DELETE FROM news WHERE id = ?1 AND version = ?2").bind(before.id, before.version),
    db
      .prepare(AUDIT_IF_CHANGED)
      .bind(actor, "delete", String(before.id), now, JSON.stringify(auditChanges(editableNews(before), {}))),
  ]);
  return deleted.meta.changes === 1;
}
