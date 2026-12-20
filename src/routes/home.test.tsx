import { render, screen } from "@testing-library/react";
import { UiProvider } from "@team6083/ui";
import { I18nextProvider } from "react-i18next";

import type { AppConfig } from "../config";
import i18n from "../i18n";
import Home from "./home";

let config: AppConfig;
vi.mock("../config", () => ({ useRuntimeConfig: () => config }));

function renderHome() {
  return render(
    <I18nextProvider i18n={i18n}>
      <UiProvider locale={i18n.language}>
        <Home />
      </UiProvider>
    </I18nextProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  config = {
    apis: {},
    oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
    orgName: "Example Robotics",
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

  it("says so when no service is configured", () => {
    config = { ...config, services: [] };
    renderHome();
    expect(screen.getByText("No services yet")).toBeInTheDocument();
  });
});
