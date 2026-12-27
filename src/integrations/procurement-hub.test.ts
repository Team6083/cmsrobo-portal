import { UnexpectedResponseError } from "./api";
import { appLink } from "./api";
import { taskRows } from "./procurement-hub";

const member = {
  proposalDrafts: [],
  proposalsToHandle: [{ batch: {}, count: 0 }],
  itemsToReview: [{ batch: {}, count: 3 }, { batch: {}, count: 1 }],
  returnedItems: [],
  reviewsToConfirm: [],
};

describe("taskRows", () => {
  it("counts a member's batch work and leaves out kinds with none", () => {
    expect(taskRows(member)).toEqual([
      { kind: "proposals", count: 1, path: "" },
      { kind: "review", count: 2, path: "" },
    ]);
  });

  it("adds a purchaser's work, counting items across vendors", () => {
    expect(
      taskRows({
        ...member,
        itemsToPurchase: [
          { vendorId: "v1", vendor: "Shop", inactive: false, count: 4, myBatches: 0 },
          { vendorId: null, vendor: null, inactive: false, count: 2, myBatches: 1 },
        ],
        draftVendorOrders: { count: 1, mine: 1 },
        openProblems: { count: 0, mine: 0 },
        linesToClose: { count: 2, mine: 0 },
        deliveriesToMatch: { count: 5 },
      }).slice(2),
    ).toEqual([
      { kind: "purchase", count: 6, path: "purchasing" },
      { kind: "draftOrders", count: 1, path: "vendor-orders?status=draft" },
      { kind: "linesToClose", count: 2, path: "receiving" },
      { kind: "deliveriesToMatch", count: 5, path: "receiving" },
    ]);
  });

  it("rejects a shape it doesn't know, rather than show wrong counts", () => {
    expect(() => taskRows([])).toThrow(UnexpectedResponseError);
    expect(() => taskRows({ ...member, itemsToReview: 2 })).toThrow("itemsToReview is not a list");
    expect(() => taskRows({ ...member, openProblems: { total: 1 } })).toThrow(
      "openProblems.count is not a count",
    );
    expect(() => taskRows({ ...member, itemsToPurchase: [{ count: -1 }] })).toThrow(
      "itemsToPurchase[].count is not a count",
    );
  });
});

describe("appLink", () => {
  it("keeps the app's base path", () => {
    expect(appLink("https://app.example.org/procure", "purchasing")).toBe(
      "https://app.example.org/procure/purchasing",
    );
    expect(appLink("https://app.example.org/", "vendor-orders?status=draft")).toBe(
      "https://app.example.org/vendor-orders?status=draft",
    );
    expect(appLink("https://app.example.org/", "")).toBe("https://app.example.org/");
  });
});
