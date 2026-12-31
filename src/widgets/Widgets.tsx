import { SimpleGrid, Stack } from "@chakra-ui/react";
import { isMissingRole, TitleBar } from "@team6083/ui";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuClipboardList, LuShoppingCart } from "react-icons/lu";
import { useAuth } from "react-oidc-context";

import { useRuntimeConfig, type AppConfig, type WidgetConfig, type WidgetType } from "../config";
import { useTokenSource, type TokenSource } from "../integrations/api";
import { fetchTaskRows } from "../integrations/procurement-hub";
import { fetchWorkRows } from "../integrations/work-orders";
import { TaskWidget } from "./TaskWidget";
import type { WidgetRow } from "./types";

type Context = { baseUrl: string; tokens: TokenSource };

/** How each kind of widget loads the work it shows, its icon, and where its texts are in the locales. */
type WidgetDefinition = {
  fetch: (ctx: Context, signal: AbortSignal) => Promise<WidgetRow[]>;
  icon: React.ReactNode;
  texts: string;
};

const WIDGETS: Record<WidgetType, WidgetDefinition> = {
  "procurement-hub": {
    fetch: ({ baseUrl, tokens }, signal) => fetchTaskRows(baseUrl, tokens, signal),
    icon: <LuShoppingCart />,
    texts: "widgets.procurementHub",
  },
  "work-orders": {
    fetch: ({ baseUrl, tokens }, signal) => fetchWorkRows(baseUrl, tokens, signal),
    icon: <LuClipboardList />,
    texts: "widgets.workOrders",
  },
};

/**
 * Shown only with something to act on: work waiting, or an error the user
 * should know about. Loading, nothing waiting and no access to the system
 * (missing_role) show nothing.
 */
function isShown(query: UseQueryResult<WidgetRow[]>): boolean {
  if (query.isError) return !isMissingRole(query.error);
  if (query.isSuccess) return query.data.length > 0;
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
    .filter(({ query }) => isShown(query));
  if (shown.length === 0) return null;

  return (
    <Stack gap="3">
      <TitleBar level={2} title={t("widgets.title")} />
      <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} gap="4">
        {shown.map(({ widget, query }) => {
          const { icon, texts } = WIDGETS[widget.type];
          return (
            <TaskWidget key={`${widget.type}:${widget.api}`} widget={widget} icon={icon} texts={texts} query={query} />
          );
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
