// procurement-hub, whose web app is SupplyHub: its batch and order search, and
// GET /api/v1/me/tasks, reduced to what the home page shows:
// how much work of each kind waits for the user, and where in SupplyHub, its web
// app, it is done. Its shape is checked here, so a change on procurement-hub's side
// shows as an error in the widget rather than wrong numbers.

import { z } from "zod";

import { HITS_PER_KIND, type SearchPage, type SearchRequest } from "../search/types";
import { appLink, getJson, getParsed, UnexpectedResponseError, type TokenSource } from "./api";

/** The kinds of work, in the order SupplyHub's own home page lists them. */
export const TASK_KINDS = [
  "drafts",
  "proposals",
  "review",
  "returned",
  "confirm",
  "purchase",
  "draftOrders",
  "problems",
  "linesToClose",
  "deliveriesToMatch",
] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export type TaskRow = {
  kind: TaskKind;
  count: number;
  /** Where in SupplyHub it is done, relative to its root. */
  path: string;
};

/** Each kind's field in MyTasks and SupplyHub page. Batch work is listed on its home page. */
const SOURCES: Record<TaskKind, { field: string; path: string }> = {
  drafts: { field: "proposalDrafts", path: "" },
  proposals: { field: "proposalsToHandle", path: "" },
  review: { field: "itemsToReview", path: "" },
  returned: { field: "returnedItems", path: "" },
  confirm: { field: "reviewsToConfirm", path: "" },
  purchase: { field: "itemsToPurchase", path: "purchasing" },
  draftOrders: { field: "draftVendorOrders", path: "vendor-orders?status=draft" },
  problems: { field: "openProblems", path: "receiving" },
  linesToClose: { field: "linesToClose", path: "receiving" },
  deliveriesToMatch: { field: "deliveriesToMatch", path: "receiving" },
};

/** Lists: one entry per batch or item. */
const LIST_FIELDS = new Set(["proposalDrafts", "proposalsToHandle", "itemsToReview", "returnedItems", "reviewsToConfirm"]);
/** Only purchasers and receivers get these. */
const OPTIONAL_FIELDS = new Set(["itemsToPurchase", "draftVendorOrders", "openProblems", "linesToClose", "deliveriesToMatch"]);

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

function countOf(body: Record<string, unknown>, field: string): number {
  const value = body[field];
  if (value === undefined && OPTIONAL_FIELDS.has(field)) return 0;
  if (LIST_FIELDS.has(field)) {
    if (!Array.isArray(value)) throw new UnexpectedResponseError(`${field} is not a list`);
    return value.length;
  }
  if (field === "itemsToPurchase") {
    // Grouped by vendor; the widget shows the items.
    if (!Array.isArray(value)) throw new UnexpectedResponseError(`${field} is not a list`);
    return value.reduce<number>((sum, group: unknown) => {
      const count = (group as { count?: unknown } | null)?.count;
      if (!isCount(count)) throw new UnexpectedResponseError(`${field}[].count is not a count`);
      return sum + count;
    }, 0);
  }
  const count = (value as { count?: unknown } | null)?.count;
  if (!isCount(count)) throw new UnexpectedResponseError(`${field}.count is not a count`);
  return count;
}

/** The work waiting for the user, leaving out kinds with none. */
export function taskRows(body: unknown): TaskRow[] {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new UnexpectedResponseError("the body is not an object");
  }
  const record = body as Record<string, unknown>;
  return TASK_KINDS.map((kind) => ({
    kind,
    count: countOf(record, SOURCES[kind].field),
    path: SOURCES[kind].path,
  })).filter((row) => row.count > 0);
}

export async function fetchTaskRows(baseUrl: string, tokens: TokenSource, signal?: AbortSignal): Promise<TaskRow[]> {
  return taskRows(await getJson(new URL("/api/v1/me/tasks", baseUrl).href, tokens, signal));
}

const BatchesSchema = z.object({
  items: z.array(
    z.object({ id: z.string(), number: z.number().nullable(), title: z.string(), description: z.string() }),
  ),
  nextCursor: z.string().nullable(),
});

const VendorOrdersSchema = z.object({
  items: z.array(
    z.object({ id: z.string(), number: z.number(), vendorName: z.string(), externalOrderNo: z.string() }),
  ),
  nextCursor: z.string().nullable(),
});

/** Purchasing batches the user can read, by title. */
export async function searchBatches({ baseUrl, appUrl, tokens, query, signal }: SearchRequest): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(HITS_PER_KIND) });
  const page = await getParsed(new URL(`/api/v1/batches?${params}`, baseUrl).href, BatchesSchema, tokens, signal);
  return {
    hits: page.items.map((batch) => ({
      id: batch.id,
      title: batch.number === null ? batch.title : `#${batch.number} ${batch.title}`,
      detail: batch.description || undefined,
      href: appLink(appUrl, `batches/${encodeURIComponent(batch.id)}`),
    })),
    moreHref: page.nextCursor ? appLink(appUrl, `batches?${new URLSearchParams({ q: query })}`) : undefined,
  };
}

/** Vendor orders the user can see, by VO number or the vendor's own order number. */
export async function searchVendorOrders({
  baseUrl,
  appUrl,
  tokens,
  query,
  signal,
}: SearchRequest): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(HITS_PER_KIND) });
  const url = new URL(`/api/v1/vendor-orders?${params}`, baseUrl).href;
  const page = await getParsed(url, VendorOrdersSchema, tokens, signal);
  return {
    hits: page.items.map((order) => ({
      id: order.id,
      title: `VO-${order.number} ${order.vendorName}`,
      detail: order.externalOrderNo || undefined,
      href: appLink(appUrl, `vendor-orders/${encodeURIComponent(order.id)}`),
    })),
    moreHref: page.nextCursor ? appLink(appUrl, `vendor-orders?${new URLSearchParams({ q: query })}`) : undefined,
  };
}
