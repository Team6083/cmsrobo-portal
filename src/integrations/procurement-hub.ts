// procurement-hub's GET /api/v1/me/tasks, reduced to what the home page shows:
// how much work of each kind waits for the user, and where in procurement-hub
// it is done. Its shape is checked here, so a change on procurement-hub's side
// shows as an error in the widget rather than wrong numbers.

import { getJson, UnexpectedResponseError, type TokenSource } from "./api";

/** The kinds of work, in the order procurement-hub's own home page lists them. */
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
  /** Where in procurement-hub it is done, relative to its root. */
  path: string;
};

/** Each kind's field in MyTasks and procurement-hub page. Batch work is listed on its home page. */
const SOURCES: Record<TaskKind, { field: string; path: string }> = {
  drafts: { field: "proposalDrafts", path: "" },
  proposals: { field: "proposalsToHandle", path: "" },
  review: { field: "itemsToReview", path: "" },
  returned: { field: "returnedItems", path: "" },
  confirm: { field: "reviewsToConfirm", path: "" },
  purchase: { field: "itemsToPurchase", path: "purchasing" },
  draftOrders: { field: "draftVendorOrders", path: "vendor-orders?status=draft" },
  problems: { field: "openProblems", path: "receiving" },
  linesToClose: { field: "linesToClose", path: "vendor-orders" },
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

/** A page of procurement-hub, keeping any base path its URL has. */
export function appLink(appUrl: string, path: string): string {
  const root = appUrl.endsWith("/") ? appUrl : `${appUrl}/`;
  return new URL(path, root).href;
}

export async function fetchTaskRows(baseUrl: string, tokens: TokenSource, signal?: AbortSignal): Promise<TaskRow[]> {
  return taskRows(await getJson(new URL("/api/v1/me/tasks", baseUrl).href, tokens, signal));
}
