import { useEffect } from "react";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import { Box, Button, Code, Text } from "@chakra-ui/react";
import {
  AccountMenu,
  AppCommitProvider,
  AppShell,
  BuildInfo,
  LanguageMenu,
  SignInButton,
  SignOutMenuItem,
  StatusPage,
  Toaster,
  UiProvider,
  useFrontendOutdated,
} from "@team6083/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import { LuFileQuestion, LuTriangleAlert } from "react-icons/lu";

import type { Route } from "./+types/root";
import { AuthProvider, useSignIn, useSignOut } from "./auth";
import { RuntimeConfigProvider, useRuntimeConfig } from "./config";
import i18n, { detectLanguage, LANGUAGE_OPTIONS, setLanguage } from "./i18n";

export function Layout({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  return (
    // next-themes sets the color-mode class on <html> before hydration.
    <html lang={i18n.language} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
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

  useEffect(() => {
    void i18n.changeLanguage(detectLanguage());
  }, []);

  // Nothing else initializes until config.json has loaded.
  return (
    <RuntimeConfigProvider>
      <AuthProvider>
        <AppCommitProvider buildCommit={null} frontendOutdated={frontendOutdated}>
          <Frame>
            <Outlet />
          </Frame>
          <Toaster />
        </AppCommitProvider>
      </AuthProvider>
    </RuntimeConfigProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { orgName } = useRuntimeConfig();
  return (
    <AppShell
      appName={t("app.name")}
      orgName={orgName}
      renderLink={(href, children) => <Link to={href}>{children}</Link>}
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

function Account() {
  const { i18n } = useTranslation();
  const auth = useAuth();
  const signIn = useSignIn();
  const signOut = useSignOut();

  if (auth.isLoading) return null;
  if (!auth.user) return <SignInButton onClick={signIn} />;

  const { name, preferred_username, email, picture } = auth.user.profile;
  return (
    <AccountMenu name={name ?? preferred_username ?? ""} image={picture} detail={email}>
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

  useEffect(() => {
    void i18n.changeLanguage(detectLanguage());
  }, []);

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
