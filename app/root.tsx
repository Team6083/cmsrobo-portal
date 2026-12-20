import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  Link,
  ScrollRestoration,
} from "react-router";

import { Box, Button, Code } from "@chakra-ui/react";
import {
  AppCommitProvider,
  AppOutdatedBanner,
  StatusPage,
  Toaster,
  UiProvider,
  useFrontendOutdated,
} from "@team6083/ui";
import { LuFileQuestion, LuTriangleAlert } from "react-icons/lu";

import type { Route } from "./+types/root";
import { RuntimeConfigProvider } from "./config";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    // next-themes sets the color-mode class on <html> before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <UiProvider locale="en">{children}</UiProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const frontendOutdated = useFrontendOutdated({
    buildCommit: import.meta.env.VITE_COMMIT_SHA,
    url: `${import.meta.env.BASE_URL}version.json`,
  });

  // Nothing else initializes until config.json has loaded.
  return (
    <RuntimeConfigProvider>
      <AppCommitProvider buildCommit={null} frontendOutdated={frontendOutdated}>
        <AppOutdatedBanner />
        <Outlet />
        <Toaster />
      </AppCommitProvider>
    </RuntimeConfigProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  let title = "Something went wrong";
  let description = "An unexpected error occurred.";
  let stack: string | undefined;

  if (notFound) {
    title = "Page not found";
    description = "The requested page could not be found.";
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
          <Link to="/">Back to home</Link>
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
