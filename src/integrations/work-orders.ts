// work-orders, whose web app is botyard: how much work of each kind waits for
// the user, as the views of botyard's work order page. Reads only. The API has
// no text search over work orders, so it is not a source of the portal's search.

import { z } from "zod";

import type { WidgetRow } from "../widgets/types";
import { getParsed, type TokenSource } from "./api";

/** The kinds of work, in the order botyard looks for something to open. */
export type WorkKind = "mine" | "returned" | "review" | "inspect" | "plan";
export type WorkRow = WidgetRow<WorkKind>;

/** The most work in progress looked through for parts to inspect; the API's page limit. */
const INSPECT_PAGE = 100;

const WorkshopsSchema = z.object({
  items: z.array(z.object({ key: z.string(), myScopes: z.array(z.string()) })),
});

const GroupsSchema = z.object({
  items: z.array(z.object({ workOrderCount: z.int().min(1), overdueCount: z.int().min(0) })),
});

const WorkOrdersSchema = z.object({
  items: z.array(
    z.object({
      workshop: z.string(),
      overdue: z.boolean(),
      counts: z.object({ awaitingInspection: z.int().min(0) }),
    }),
  ),
  // Absent on the last page.
  nextCursor: z.string().optional(),
});

const viewPath = (kind: WorkKind) => `work-orders?view=${kind}`;

/** The work waiting for the user, leaving out kinds with none. */
export async function fetchWorkRows(baseUrl: string, tokens: TokenSource, signal?: AbortSignal): Promise<WorkRow[]> {
  const get = <S extends z.ZodType>(path: string, schema: S, params?: Record<string, string>) => {
    const query = params ? `?${new URLSearchParams(params)}` : "";
    return getParsed(new URL(`/api/v1/${path}${query}`, baseUrl).href, schema, tokens, signal);
  };

  // The groups cover every match without paging, so their sum is the exact number.
  const count = async (kind: WorkKind, filters: Record<string, string>): Promise<WorkRow> => {
    const { items } = await get("work-order-groups", GroupsSchema, filters);
    return {
      kind,
      count: items.reduce((sum, group) => sum + group.workOrderCount, 0),
      overdue: items.reduce((sum, group) => sum + group.overdueCount, 0),
      path: viewPath(kind),
    };
  };

  // The API can't filter by parts awaiting inspection, so this looks through
  // one page of the work in progress, the most urgent first.
  const toInspect = async (workshops: Set<string>): Promise<WorkRow> => {
    const page = await get("work-orders", WorkOrdersSchema, {
      status: "in_progress",
      sort: "urgent",
      limit: String(INSPECT_PAGE),
    });
    const waiting = page.items.filter((w) => workshops.has(w.workshop) && w.counts.awaitingInspection > 0);
    return {
      kind: "inspect",
      count: waiting.length,
      more: page.nextCursor !== undefined,
      overdue: waiting.filter((w) => w.overdue).length,
      path: viewPath("inspect"),
    };
  };

  const workshops = (await get("workshops", WorkshopsSchema)).items;
  const where = (scope: string) => new Set(workshops.filter((w) => w.myScopes.includes(scope)).map((w) => w.key));
  const manages = where("work_orders:manage").size > 0;
  const inspects = where("work_orders:inspect");

  const rows = await Promise.all([
    count("mine", { assignee: "me", status: "accepted,in_progress" }),
    count("returned", { requester: "me", status: "returned" }),
    ...(manages ? [count("review", { status: "submitted" })] : []),
    ...(inspects.size > 0 ? [toInspect(inspects)] : []),
    ...(manages ? [count("plan", { assignee: "none", status: "accepted" })] : []),
  ]);
  return rows.filter((row) => row.count > 0);
}
