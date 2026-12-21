import { render, screen } from "@testing-library/react";
import { UiProvider } from "@team6083/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";

import type { AppConfig } from "../config";
import i18n from "../i18n";
import Home, { formatToday, groupServices, latestNews } from "./home";

let config: AppConfig;
vi.mock("../config", () => ({ useRuntimeConfig: () => config }));

let profile: Record<string, string> | undefined;
vi.mock("react-oidc-context", () => ({
  useAuth: () => ({ user: profile ? { profile } : null }),
}));

function renderHome() {
  return render(
    <I18nextProvider i18n={i18n}>
      <UiProvider locale={i18n.language}>
        <QueryClientProvider client={new QueryClient()}>
          <Home />
        </QueryClientProvider>
      </UiProvider>
    </I18nextProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  profile = { sub: "1", given_name: "Ada", family_name: "Lovelace", preferred_username: "ada" };
  config = {
    apis: {},
    oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
    orgName: "Example Robotics",
    categories: [],
    widgets: [],
    news: [
      { text: "Old news", date: "2026-11-02" },
      {
        text: { en: "Lab cleanup on Friday", "zh-TW": "週五大掃除" },
        date: "2026-12-18",
        url: "https://wiki.example.org/cleanup",
      },
    ],
    services: [
      {
        url: "https://wiki.example.org/",
        name: "Wiki",
        description: { en: "Guides and rules.", "zh-TW": "教學與規範。" },
        icon: "book",
      },
      {
        url: "https://archive.example.org/",
        name: { en: "Archive", "zh-TW": "網頁封存" },
        note: { en: "Ask an admin for access." },
        beta: true,
      },
    ],
  };
});

describe("Home", () => {
  it("links to each configured service in a new tab", () => {
    renderHome();
    const wiki = screen.getByRole("link", { name: "Open Wiki" });
    expect(wiki).toHaveAttribute("href", "https://wiki.example.org/");
    expect(wiki).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("link", { name: "Open Archive" })).toHaveAttribute(
      "href",
      "https://archive.example.org/",
    );
    expect(screen.getByText("Guides and rules.")).toBeInTheDocument();
    expect(screen.getByText("Ask an admin for access.")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
  });

  it("shows the services' text in the current language", async () => {
    await i18n.changeLanguage("zh-TW");
    renderHome();
    expect(screen.getByRole("heading", { name: "團隊服務" })).toBeInTheDocument();
    expect(screen.getByText("網頁封存")).toBeInTheDocument();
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
    expect(screen.getByRole("link", { name: "Lab cleanup on Friday" })).toHaveAttribute(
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
    config = {
      ...config,
      categories: [{ id: "docs", name: { en: "Documents", "zh-TW": "文件" } }],
      services: config.services.map((service, i) =>
        i === 0 ? { ...service, category: "docs" } : service,
      ),
    };
    renderHome();
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Documents", "Other"]);
    expect(screen.getByRole("heading", { level: 4, name: "Open Wiki" })).toBeInTheDocument();
    await i18n.changeLanguage("zh-TW");
    expect(await screen.findByRole("heading", { level: 3, name: "文件" })).toBeInTheDocument();
  });

  it("shows no category headings when none is in use", () => {
    renderHome();
    expect(screen.queryByRole("heading", { name: "Other" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Open Wiki" })).toBeInTheDocument();
  });

  it("says so when no service is configured", () => {
    config = { ...config, services: [] };
    renderHome();
    expect(screen.getByText("No services yet")).toBeInTheDocument();
  });
});

describe("latestNews", () => {
  it("picks the newest by date, the first listed on a tie", () => {
    const a = { text: "a", date: "2026-12-01" };
    const b = { text: "b", date: "2026-12-05" };
    const c = { text: "c", date: "2026-12-05" };
    expect(latestNews([a, b, c])).toBe(b);
    expect(latestNews([])).toBeUndefined();
  });
});

describe("groupServices", () => {
  const wiki = { url: "https://wiki/", name: "Wiki", category: "docs" };
  const chat = { url: "https://chat/", name: "Chat", category: "talk" };
  const misc = { url: "https://misc/", name: "Misc" };

  it("follows the categories' order and leaves out empty ones", () => {
    const categories = [
      { id: "talk", name: "Talk" },
      { id: "empty", name: "Empty" },
      { id: "docs", name: "Docs" },
    ];
    expect(groupServices([wiki, misc, chat], categories)).toEqual([
      { category: categories[0], services: [chat] },
      { category: categories[2], services: [wiki] },
      { services: [misc] },
    ]);
  });

  it("puts everything in one group without categories", () => {
    expect(groupServices([wiki, misc], [])).toEqual([{ services: [wiki, misc] }]);
  });
});
