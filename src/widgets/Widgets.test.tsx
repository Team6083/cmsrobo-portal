import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UiProvider } from "@team6083/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";

import type { AppConfig } from "../config";
import i18n from "../i18n";
import { Widgets } from "./Widgets";

let config: AppConfig;
vi.mock("../config", () => ({
  useRuntimeConfig: () => config,
  useApiBaseUrl: (name: string) => config.apis[name].baseUrl,
}));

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
    services: [],
    categories: [],
    news: [],
    widgets: [{ type: "procurement-hub", api: "procurement", url: "https://procure.example.org/" }],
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

  it("says when nothing waits", async () => {
    fetchMock.mockResolvedValue(
      json(200, { proposalDrafts: [], proposalsToHandle: [], itemsToReview: [], returnedItems: [], reviewsToConfirm: [] }),
    );
    renderWidgets();
    expect(await screen.findByText("Nothing waits for you.")).toBeInTheDocument();
  });

  it("tells a user without the role to ask an admin, with no retry", async () => {
    fetchMock.mockResolvedValue(json(403, { error: { code: "missing_role", message: "" } }));
    renderWidgets();
    expect(await screen.findByText(/don't have access/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("offers a retry when the API fails", async () => {
    fetchMock
      .mockResolvedValueOnce(json(503, { error: { code: "upstream_unavailable", message: "" } }))
      .mockResolvedValueOnce(
        json(200, { proposalDrafts: [], proposalsToHandle: [], itemsToReview: [], returnedItems: [], reviewsToConfirm: [] }),
      );
    renderWidgets();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Nothing waits for you.")).toBeInTheDocument();
  });

  it("shows nothing to a visitor who isn't signed in", () => {
    signedIn = false;
    renderWidgets();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
