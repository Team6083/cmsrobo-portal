import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UiProvider } from "@team6083/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";

import type { AppConfig } from "../config";
import i18n from "../i18n";
import { Widgets } from "./Widgets";

let config: AppConfig;
vi.mock("../config", () => ({ useRuntimeConfig: () => config }));

let signedIn: boolean;
vi.mock("react-oidc-context", () => ({
  useAuth: () => ({
    user: signedIn ? { access_token: "token", profile: { sub: "user-1" } } : null,
    signinSilent: () => Promise.resolve(null),
  }),
}));

const fetchMock = vi.fn<typeof fetch>();

function renderWidgets() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <UiProvider locale={i18n.language}>
        <QueryClientProvider client={client}>
          <Widgets />
        </QueryClientProvider>
      </UiProvider>
    </I18nextProvider>,
  );
}

const EMPTY = { proposalDrafts: [], proposalsToHandle: [], itemsToReview: [], returnedItems: [], reviewsToConfirm: [] };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(async () => {
  await i18n.changeLanguage("en");
  signedIn = true;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  config = {
    apis: { procurement: { baseUrl: "https://api.procure.example.org" } },
    oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
    widgets: [{ type: "procurement-hub", api: "procurement", url: "https://procure.example.org/" }],
    search: [],
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Widgets", () => {
  it("shows what waits in procurement-hub, linking to where it is done", async () => {
    fetchMock.mockResolvedValue(
      json(200, {
        proposalDrafts: [],
        proposalsToHandle: [],
        itemsToReview: [{ batch: {}, count: 2 }],
        returnedItems: [],
        reviewsToConfirm: [],
        itemsToPurchase: [{ vendorId: null, vendor: null, inactive: false, count: 7, myBatches: 0 }],
      }),
    );
    renderWidgets();

    const purchase = await screen.findByRole("link", { name: "Items to purchase" });
    expect(purchase).toHaveAttribute("href", "https://procure.example.org/purchasing");
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Batches with items to review" })).toHaveAttribute(
      "href",
      "https://procure.example.org/",
    );
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.procure.example.org/api/v1/me/tasks");
  });

  it("shows nothing, not even the heading, while loading or when nothing waits", async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderWidgets();
    expect(screen.queryByRole("heading", { name: "Waiting for you" })).not.toBeInTheDocument();

    answer(json(200, EMPTY));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("heading", { name: "Waiting for you" })).not.toBeInTheDocument();
  });

  it("shows nothing to a user without access to procurement-hub", async () => {
    fetchMock.mockResolvedValue(json(403, { error: { code: "missing_role", message: "" } }));
    renderWidgets();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("heading", { name: "Waiting for you" })).not.toBeInTheDocument();
  });

  it("shows an error with a retry when the API fails", async () => {
    fetchMock
      .mockResolvedValueOnce(json(503, { error: { code: "upstream_unavailable", message: "" } }))
      .mockResolvedValueOnce(json(200, { ...EMPTY, returnedItems: [{}] }));
    renderWidgets();
    expect(await screen.findByText("Couldn't load this right now.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Returned items" })).toBeInTheDocument();
  });

  it("shows work orders beside a system that fails", async () => {
    config.apis.workOrders = { baseUrl: "https://api.orders.example.org" };
    config.widgets.push({ type: "work-orders", api: "workOrders", url: "https://botyard.example.org/app" });
    fetchMock.mockImplementation(async (input) => {
      const url = new URL(input as string);
      if (url.host !== "api.orders.example.org") return json(503, { error: { code: "upstream_unavailable", message: "" } });
      if (url.pathname.endsWith("/workshops")) return json(200, { items: [{ key: "main", myScopes: ["work_orders:inspect"] }] });
      if (url.pathname.endsWith("/work-orders")) {
        const waiting = { workshop: "main", overdue: false, counts: { awaitingInspection: 1 } };
        return json(200, { items: [waiting], nextCursor: "x" });
      }
      const mine = url.searchParams.get("assignee") === "me";
      return json(200, { items: mine ? [{ workOrderCount: 6, overdueCount: 2 }] : [] });
    });
    renderWidgets();

    const orders = within(await screen.findByRole("region", { name: "Work orders" }));
    expect(orders.getByRole("link", { name: "Work assigned to you" })).toHaveAttribute(
      "href",
      "https://botyard.example.org/app/work-orders?view=mine",
    );
    expect(orders.getByText("6")).toBeInTheDocument();
    expect(orders.getByText("2 overdue")).toBeInTheDocument();
    expect(orders.getByText("1+")).toBeInTheDocument();
    const procurement = within(await screen.findByRole("region", { name: "Procurement" }));
    expect(procurement.getByText("Couldn't load this right now.")).toBeInTheDocument();
  });

  it("shows nothing to a visitor who isn't signed in", () => {
    signedIn = false;
    renderWidgets();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
