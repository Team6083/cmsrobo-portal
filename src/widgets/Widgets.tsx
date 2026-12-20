import { SimpleGrid, Stack } from "@chakra-ui/react";
import { isMissingRole, TitleBar } from "@team6083/ui";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";

import { useRuntimeConfig, type AppConfig, type WidgetConfig, type WidgetType } from "../config";
import { useTokenSource, type TokenSource } from "../integrations/api";
import { fetchTaskRows, type TaskRow } from "../integrations/procurement-hub";
import { ProcurementHubWidget } from "./ProcurementHubWidget";

type Context = { baseUrl: string; tokens: TokenSource };

/** How each kind of widget loads its data, whether it has anything to show, and how it shows it. */
type WidgetDefinition<T> = {
  fetch: (ctx: Context, signal: AbortSignal) => Promise<T>;
  hasContent: (data: T) => boolean;
  Component: (props: { widget: WidgetConfig; query: UseQueryResult<T> }) => React.ReactNode;
};

const WIDGETS: { [K in WidgetType]: WidgetDefinition<TaskRow[]> } = {
  "procurement-hub": {
    fetch: ({ baseUrl, tokens }, signal) => fetchTaskRows(baseUrl, tokens, signal),
    hasContent: (rows) => rows.length > 0,
    Component: ProcurementHubWidget,
  },
};

/**
 * Shown only with something to act on: work waiting, or an error the user
 * should know about. Loading, nothing waiting and no access to the system
 * (missing_role) show nothing.
 */
function isShown(widget: WidgetConfig, query: UseQueryResult<unknown>): boolean {
  if (query.isError) return !isMissingRole(query.error);
  if (query.isSuccess) return WIDGETS[widget.type].hasContent(query.data as TaskRow[]);
  return false;
}

/** The widgets from config.json, for signed-in users only: they read the user's own data. */
export function Widgets() {
  const { t } = useTranslation();
  const { widgets, apis } = useRuntimeConfig();
  const sub = useAuth().user?.profile.sub;
  const tokens = useTokenSource();
  const queries = useQueries({
    queries: widgets.map((widget) => queryFor(widget, apis, tokens, sub)),
  });

  if (!sub) return null;
  const shown = widgets
    .map((widget, i) => ({ widget, query: queries[i] }))
    .filter(({ widget, query }) => isShown(widget, query));
  if (shown.length === 0) return null;

  return (
    <Stack gap="3">
      <TitleBar level={2} title={t("widgets.title")} />
      <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} gap="4">
        {shown.map(({ widget, query }) => {
          const { Component } = WIDGETS[widget.type];
          return <Component key={`${widget.type}:${widget.api}`} widget={widget} query={query} />;
        })}
      </SimpleGrid>
    </Stack>
  );
}

function queryFor(widget: WidgetConfig, apis: AppConfig["apis"], tokens: TokenSource, sub: string | undefined) {
  const baseUrl = apis[widget.api].baseUrl;
  return {
    // Scoped by API and user, so another account never sees this data.
    queryKey: [widget.type, widget.api, sub],
    queryFn: ({ signal }: { signal: AbortSignal }) => WIDGETS[widget.type].fetch({ baseUrl, tokens }, signal),
    enabled: !!sub,
  };
}
