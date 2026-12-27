import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
} from "react-router";

import { Box, Button, Center, Code, IconButton, Menu, Spinner, Text } from "@chakra-ui/react";
import {
  AccountMenu,
  ApiError,
  AppCommitProvider,
  AppShell,
  BuildInfo,
  ConfigError,
  ConfigErrorPage,
  LanguageMenu,
  memberDisplayName,
  SignInButton,
  SignOutMenuItem,
  StatusPage,
  Toaster,
  Tooltip,
  UiProvider,
  useFrontendOutdated,
} from "@team6083/ui";
import { LuDownload, LuFileQuestion, LuKeyRound, LuMegaphone, LuSettings, LuTriangleAlert } from "react-icons/lu";

import type { Route } from "./+types/root";
import { AuthProvider, AutoSignIn, useSignIn, useSignOut } from "./auth";
import { loadConfig, useRuntimeConfig } from "./config";
import { useMe } from "./integrations/content";
import i18n, { detectLanguage, LANGUAGE_OPTIONS, setLanguage } from "./i18n";
import { promptInstall, useInstallPrompt } from "./install";
import { APP_NAME, appTitle, THEME_COLOR } from "./manifest";
import { PortalSearch, SearchButton } from "./search/PortalSearch";

export async function clientLoader() {
  // Before the first render, so the page never shows in the wrong language.
  await i18n.changeLanguage(detectLanguage());
  return { config: await loadConfig() };
}

// config.json is read once per page load; navigating doesn't reload it.
export function shouldRevalidate() {
  return false;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: appTitle(loaderData?.config.orgName) }];
}

// The icons and the manifest (written by scripts/write-config.mjs) make the
// portal installable. Naming the icon also stops the browser asking for
// /favicon.ico, which the SPA fallback would answer with index.html.
export const links: Route.LinksFunction = () => {
  const base = import.meta.env.BASE_URL;
  return [
    { rel: "icon", href: `${base}icon.svg`, type: "image/svg+xml" },
    { rel: "apple-touch-icon", href: `${base}apple-touch-icon.png` },
    { rel: "manifest", href: `${base}manifest.webmanifest` },
  ];
};

/** Keycloak's account console for the realm at authority. */
export function accountConsoleUrl(authority: string): string {
  return `${authority.replace(/\/+$/, "")}/account`;
}

/** While config.json loads; also what the static index.html shows. */
export function HydrateFallback() {
  return (
    <Center minH="60vh">
      <Spinner color="fg.muted" />
    </Center>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  return (
    // next-themes sets the color-mode class on <html> before hydration.
    <html lang={i18n.language} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={THEME_COLOR} />
        <Meta />
        <Links />
      </head>
      <body>
        <UiProvider locale={i18n.language}>{children}</UiProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const frontendOutdated = useFrontendOutdated({
    buildCommit: import.meta.env.VITE_APP_COMMIT,
    url: `${import.meta.env.BASE_URL}version.json`,
  });

  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: retryQuery } } }),
  );

  // Rendered only once clientLoader has loaded config.json.
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <AppCommitProvider buildCommit={null} frontendOutdated={frontendOutdated}>
          <PortalSearch>
            <Frame>
              <AutoSignIn fallback={<HydrateFallback />}>
                <Outlet />
              </AutoSignIn>
            </Frame>
          </PortalSearch>
          <Toaster />
        </AppCommitProvider>
      </QueryClientProvider>
    </AuthProvider>
  );
}

/** Retries network and server errors twice; a 4xx or an unexpected shape won't change on retry. */
export function retryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (error instanceof ApiError) return error.status === 0 || error.status >= 500;
  return false;
}

function Frame({ children }: { children: React.ReactNode }) {
  const { orgName } = useRuntimeConfig();
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // Only who may use a page gets its link; the page and the API check again.
  const me = useMe().data;
  const nav = [
    ...(me?.isAdmin
      ? [{ href: "/admin", label: t("nav.admin"), icon: <LuSettings />, active: pathname === "/admin" }]
      : []),
    ...(me?.canEditNews
      ? [{ href: "/news", label: t("nav.news"), icon: <LuMegaphone />, active: pathname === "/news" }]
      : []),
  ];
  return (
    <AppShell
      appName={APP_NAME}
      orgName={orgName}
      nav={nav.length > 0 ? nav : undefined}
      renderLink={(href, children) => <Link to={href}>{children}</Link>}
      actions={
        <>
          <SearchButton />
          <InstallButton />
        </>
      }
      account={<Account />}
      buildInfo={
        <BuildInfo
          version={import.meta.env.VITE_APP_VERSION}
          commit={import.meta.env.VITE_APP_COMMIT}
          builtAt={import.meta.env.VITE_BUILD_DATE}
        />
      }
      footer={orgName && <Text>© {new Date().getFullYear()} {orgName}</Text>}
    >
      {children}
    </AppShell>
  );
}

/**
 * Offers the browser's install dialog, signed in or not. Shown only while a
 * Chromium browser offers the install (src/install.ts).
 */
function InstallButton() {
  const { t } = useTranslation();
  const installPrompt = useInstallPrompt();
  if (!installPrompt) return null;
  return (
    <Tooltip content={t("install")}>
      <IconButton
        variant="ghost"
        size="sm"
        aria-label={t("install")}
        onClick={() => void promptInstall(installPrompt)}
      >
        <LuDownload />
      </IconButton>
    </Tooltip>
  );
}

function Account() {
  const { oidc } = useRuntimeConfig();
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const signIn = useSignIn();
  const signOut = useSignOut();

  if (auth.isLoading) return null;
  if (!auth.user) return <SignInButton onClick={signIn} />;

  const { profile } = auth.user;
  return (
    <AccountMenu
      name={memberDisplayName(profile) || (profile.preferred_username ?? "")}
      image={profile.picture}
      detail={profile.email}
      onSelect={(value) => {
        if (value === "account") window.location.assign(accountConsoleUrl(oidc.authority));
      }}
    >
      <Menu.Item value="account">
        <LuKeyRound />
        {t("account.manage")}
      </Menu.Item>

      <LanguageMenu
        languages={LANGUAGE_OPTIONS}
        value={i18n.language}
        onChange={setLanguage}
      />
      <SignOutMenuItem onSelect={() => void signOut()} />
    </AccountMenu>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const { t } = useTranslation();

  useEffect(() => {
    void i18n.changeLanguage(detectLanguage());
  }, []);

  if (error instanceof ConfigError) return <ConfigErrorPage as="main" error={error} />;

  const notFound = isRouteErrorResponse(error) && error.status === 404;
  let title = t("error.title");
  let description = t("error.description");
  let stack: string | undefined;

  if (notFound) {
    title = t("notFound.title");
    description = t("notFound.description");
  } else if (isRouteErrorResponse(error)) {
    description = error.statusText || description;
  } else if (import.meta.env.DEV && error instanceof Error) {
    description = error.message;
    stack = error.stack;
  }

  return (
    <StatusPage
      as="main"
      icon={notFound ? <LuFileQuestion /> : <LuTriangleAlert />}
      title={title}
      description={description}
      actions={
        <Button asChild variant="outline">
          <Link to="/">{t("backHome")}</Link>
        </Button>
      }
    >
      {stack && (
        <Box w="full" textAlign="start" overflowX="auto">
          <Code as="pre" display="block" p="4">
            {stack}
          </Code>
        </Box>
      )}
    </StatusPage>
  );
}
