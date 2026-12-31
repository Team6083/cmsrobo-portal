import { render, screen, waitFor } from "@testing-library/react";
import { UiProvider } from "@team6083/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";

import type { AppConfig } from "../config";
import i18n from "../i18n";
import { contentChanged } from "../integrations/content";
import Home, { formatToday, latestNews } from "./home";

let config: AppConfig;
vi.mock("../config", () => ({ useRuntimeConfig: () => config }));

let profile: Record<string, string> | undefined;
let expired: boolean;
vi.mock("react-oidc-context", () => ({
  useAuth: () => ({
    isAuthenticated: !!profile && !expired,
    user: profile ? { profile, access_token: "token-for-" + profile.sub } : null,
    signinSilent: async () => null,
  }),
}));

type Service = { url: string; name: unknown; description?: unknown; note?: unknown; icon?: string; beta: boolean; category?: string };
let services: Service[];
let categories: { id: string; name: unknown }[];
let news: { id: number; text: unknown; date: string; url?: string }[];
let failing: boolean;
const fetchMock = vi.fn<typeof fetch>(async (input) => {
  const url = String(input);
  if (failing) return new Response(JSON.stringify({ error: { code: "internal_error", message: "x" } }), { status: 500 });
  const body = url.endsWith("/api/v1/services?icons=lucide") ? { categories, services } : { items: news };
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
});

function renderHome() {
  return render(
    <I18nextProvider i18n={i18n}>
      <UiProvider locale={i18n.language}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <Home />
        </QueryClientProvider>
      </UiProvider>
    </I18nextProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  window.localStorage.clear();
  window.sessionStorage.clear();
  failing = false;
  expired = false;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  profile = { sub: "1", given_name: "Ada", family_name: "Lovelace", preferred_username: "ada" };
  config = {
    apis: {},
    oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
    orgName: "Example Robotics",
    widgets: [],
    search: [],
  };
  categories = [];
  news = [
    {
      id: 2,
      text: { en: "Lab cleanup on Friday", "zh-TW": "週五大掃除" },
      date: "2026-12-18",
      url: "https://wiki.example.org/cleanup",
    },
    { id: 1, text: "Old news", date: "2026-11-02" },
  ];
  services = [
    {
      url: "https://wiki.example.org/",
      name: "Wiki",
      description: { en: "Guides and rules.", "zh-TW": "教學與規範。" },
      icon: "book",
      beta: false,
    },
    {
      url: "https://archive.example.org/",
      name: { en: "Archive", "zh-TW": "網頁封存" },
      note: { en: "Ask an admin for access." },
      beta: true,
    },
  ];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Home", () => {
  it("links to each service from the API in a new tab", async () => {
    renderHome();
    const wiki = await screen.findByRole("link", { name: "Open Wiki" });
    expect(wiki).toHaveAttribute("href", "https://wiki.example.org/");
    expect(wiki).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Open Archive" })).toHaveAttribute(
      "href",
      "https://archive.example.org/",
    );
    expect(screen.getByText("Guides and rules.")).toBeInTheDocument();
    expect(screen.getByText("Ask an admin for access.")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    // Its own icon, and the default for one without.
    const icons = [...document.querySelectorAll("[data-icon]")].map((icon) => icon.getAttribute("data-icon"));
    expect(icons).toEqual(["book", "link"]);
  });

  it("fills the username into an address that asks for it, and leaves it out for a visitor", async () => {
    services = [{ url: "https://ai.example.org/login?sso=true&email={username}@example.org", name: "AI", beta: false }];
    const first = renderHome();
    expect(await screen.findByRole("link", { name: "Open AI" })).toHaveAttribute(
      "href",
      "https://ai.example.org/login?sso=true&email=ada@example.org",
    );
    first.unmount();

    profile = undefined;
    renderHome();
    expect(await screen.findByRole("link", { name: "Open AI" })).toHaveAttribute(
      "href",
      "https://ai.example.org/login?sso=true",
    );
  });

  it("leaves the username out once the session has expired", async () => {
    services = [{ url: "https://ai.example.org/login?sso=true&email={username}@example.org", name: "AI", beta: false }];
    expired = true;
    renderHome();
    expect(await screen.findByRole("link", { name: "Open AI" })).toHaveAttribute(
      "href",
      "https://ai.example.org/login?sso=true",
    );
  });

  it("shows the services' text in the current language", async () => {
    await i18n.changeLanguage("zh-TW");
    renderHome();
    expect(screen.getByRole("heading", { name: "團隊服務" })).toBeInTheDocument();
    expect(await screen.findByText("網頁封存")).toBeInTheDocument();
    expect(screen.getByText("教學與規範。")).toBeInTheDocument();
  });

  it("greets the signed-in user by name", async () => {
    renderHome();
    expect(screen.getByRole("heading", { level: 1, name: "Hi, Ada Lovelace" })).toBeInTheDocument();
    await i18n.changeLanguage("zh-TW");
    expect(await screen.findByRole("heading", { name: "嗨，Ada Lovelace" })).toBeInTheDocument();
  });

  it("falls back to the username when the profile has no name", () => {
    profile = { sub: "1", preferred_username: "ada" };
    renderHome();
    expect(screen.getByRole("heading", { level: 1, name: "Hi, ada" })).toBeInTheDocument();
  });

  it("welcomes to the organization when nobody is signed in", () => {
    profile = undefined;
    renderHome();
    expect(
      screen.getByRole("heading", { level: 1, name: "Welcome to Example Robotics" }),
    ).toBeInTheDocument();
  });

  it("shows the newest notice, linked, in the current language", async () => {
    renderHome();
    expect(await screen.findByRole("link", { name: "Lab cleanup on Friday" })).toHaveAttribute(
      "href",
      "https://wiki.example.org/cleanup",
    );
    expect(screen.queryByText("Old news")).not.toBeInTheDocument();
    await i18n.changeLanguage("zh-TW");
    expect(await screen.findByRole("link", { name: "週五大掃除" })).toBeInTheDocument();
  });

  it.each([
    ["en", "Sunday, December 20"],
    ["zh-TW", "12 月 20 日 星期日"],
  ])("formats the date in %s with spaces around the numbers", (locale, text) => {
    expect(formatToday(new Date(2026, 11, 20, 9), locale)).toBe(text);
  });

  it("shows today's date", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 9), toFake: ["Date"] });
    try {
      renderHome();
      expect(screen.getByText("Sunday, December 20")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists services under their categories, the rest under Other", async () => {
    categories = [{ id: "docs", name: { en: "Documents", "zh-TW": "文件" } }];
    services = services.map((service, i) => (i === 0 ? { ...service, category: "docs" } : service));
    renderHome();
    await screen.findByRole("heading", { level: 3, name: "Documents" });
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Documents", "Other"]);
    expect(screen.getByRole("heading", { level: 4, name: "Open Wiki" })).toBeInTheDocument();
    await i18n.changeLanguage("zh-TW");
    expect(await screen.findByRole("heading", { level: 3, name: "文件" })).toBeInTheDocument();
  });

  it("shows no category headings when none is in use", async () => {
    renderHome();
    expect(await screen.findByRole("heading", { level: 3, name: "Open Wiki" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Other" })).not.toBeInTheDocument();
  });

  it("says so when there are no services", async () => {
    services = [];
    renderHome();
    expect(await screen.findByText("No services yet")).toBeInTheDocument();
  });

  it("sends the token when signed in, and nothing when not", async () => {
    renderHome();
    await screen.findByRole("link", { name: "Open Wiki" });
    const headers = (fetchMock.mock.calls[0][1]?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-for-1");

    fetchMock.mockClear();
    profile = undefined;
    renderHome();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    for (const [, init] of fetchMock.mock.calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
    }
  });

  it("asks past the browser's cache once content was saved here", async () => {
    const first = renderHome();
    await screen.findByRole("link", { name: "Open Wiki" });
    expect(fetchMock.mock.calls[0][1]?.cache).toBeUndefined();
    first.unmount();

    fetchMock.mockClear();
    contentChanged();
    renderHome();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    for (const [, init] of fetchMock.mock.calls) expect(init?.cache).toBe("no-cache");
  });

  it("says so, with a retry, when the services can't be loaded", async () => {
    failing = true;
    renderHome();
    expect(await screen.findByText("Couldn't load the services.")).toBeInTheDocument();
    failing = false;
    screen.getByRole("button", { name: "Try again" }).click();
    expect(await screen.findByRole("link", { name: "Open Wiki" })).toBeInTheDocument();
  });

  it("falls back to this person's last copy when the API fails", async () => {
    const first = renderHome();
    await screen.findByRole("link", { name: "Open Wiki" });
    first.unmount();

    failing = true;
    renderHome();
    expect(await screen.findByText(/Showing the services from your last visit/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Wiki" })).toBeInTheDocument();
  });

  it("doesn't show one person's copy to another", async () => {
    const first = renderHome();
    await screen.findByRole("link", { name: "Open Wiki" });
    first.unmount();

    failing = true;
    profile = { sub: "2", preferred_username: "bob" };
    renderHome();
    expect(await screen.findByText("Couldn't load the services.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Wiki" })).not.toBeInTheDocument();
  });

  it("keeps a signed-in copy only for the session, a visitor's for good", async () => {
    const first = renderHome();
    await screen.findByRole("link", { name: "Open Wiki" });
    first.unmount();
    expect(Object.keys(window.sessionStorage).filter((key) => key.startsWith("portal.content."))).not.toEqual([]);
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith("portal.content."))).toEqual([]);

    profile = undefined;
    renderHome();
    await screen.findByRole("link", { name: "Open Wiki" });
    expect(Object.keys(window.localStorage)).toContain("portal.content.v2.services.anonymous");
  });
});

describe("latestNews", () => {
  it("picks the newest by date, the first listed on a tie", () => {
    const a = { id: 1, text: "a", date: "2026-12-01" };
    const b = { id: 2, text: "b", date: "2026-12-05" };
    const c = { id: 3, text: "c", date: "2026-12-05" };
    expect(latestNews([a, b, c])).toBe(b);
    expect(latestNews([])).toBeUndefined();
  });
});
