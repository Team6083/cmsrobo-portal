import { UnexpectedResponseError } from "./api";
import { fetchWorkRows } from "./work-orders";

const API = "https://api.example.org";
const tokens = { token: () => "token", renew: async () => undefined };

let scopes: string[];
/** The groups each question gets, by the filter that tells it apart; none by default. */
let groups: Record<string, unknown[]>;
let inProgress: unknown;
let asked: string[];

const group = (workOrderCount: number, overdueCount = 0) => ({ workOrderCount, overdueCount, stockKey: "", process: null });
const workOrder = (awaitingInspection: number, overdue = false, workshop = "main") => ({
  workshop,
  overdue,
  counts: { awaitingInspection },
});

beforeEach(() => {
  scopes = ["work_orders:view", "work_orders:create"];
  groups = {};
  inProgress = { items: [] };
  asked = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    asked.push(url.pathname + decodeURIComponent(url.search));
    if (url.pathname === "/api/v1/workshops") {
      return Response.json({ items: [{ key: "main", myScopes: scopes }, { key: "other", myScopes: [] }] });
    }
    if (url.pathname === "/api/v1/work-orders") return Response.json(inProgress);
    return Response.json({ items: groups[url.searchParams.get("status")!] ?? [] });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchWorkRows", () => {
  it("adds up a member's own work and asks for nothing else", async () => {
    groups = { "accepted,in_progress": [group(2, 1), group(3)], returned: [group(1)] };
    expect(await fetchWorkRows(API, tokens)).toEqual([
      { kind: "mine", count: 5, overdue: 1, path: "work-orders?view=mine" },
      { kind: "returned", count: 1, overdue: 0, path: "work-orders?view=returned" },
    ]);
    expect(asked).toEqual([
      "/api/v1/workshops",
      "/api/v1/work-order-groups?assignee=me&status=accepted,in_progress",
      "/api/v1/work-order-groups?requester=me&status=returned",
    ]);
  });

  it("adds what waits for a manager", async () => {
    scopes.push("work_orders:manage");
    groups = { submitted: [group(4)], accepted: [group(2, 2)] };
    expect(await fetchWorkRows(API, tokens)).toEqual([
      { kind: "review", count: 4, overdue: 0, path: "work-orders?view=review" },
      { kind: "plan", count: 2, overdue: 2, path: "work-orders?view=plan" },
    ]);
    expect(asked).toContain("/api/v1/work-order-groups?assignee=none&status=accepted");
  });

  it("counts what an inspector may inspect, in the workshops where they may", async () => {
    scopes.push("work_orders:inspect");
    inProgress = { items: [workOrder(3, true), workOrder(1), workOrder(0, true), workOrder(5, false, "other")] };
    expect(await fetchWorkRows(API, tokens)).toEqual([
      { kind: "inspect", count: 2, more: false, overdue: 1, path: "work-orders?view=inspect" },
    ]);
    expect(asked).toContain("/api/v1/work-orders?status=in_progress&sort=urgent&limit=100");

    inProgress = { items: [workOrder(3)], nextCursor: "x" };
    expect(await fetchWorkRows(API, tokens)).toMatchObject([{ kind: "inspect", count: 1, more: true }]);
  });

  it("rejects a shape it doesn't know, rather than show wrong counts", async () => {
    groups = { returned: [{ workOrderCount: "1", overdueCount: 0 }] };
    await expect(fetchWorkRows(API, tokens)).rejects.toThrow(UnexpectedResponseError);
    groups = {};
    scopes.push("work_orders:inspect");
    inProgress = { items: [{ workshop: "main", overdue: false }] };
    await expect(fetchWorkRows(API, tokens)).rejects.toThrow(UnexpectedResponseError);
  });
});
