import { SimpleGrid, Stack } from "@chakra-ui/react";
import { TitleBar } from "@team6083/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";

import { useRuntimeConfig, type WidgetConfig, type WidgetType } from "../config";
import { ProcurementHubWidget } from "./ProcurementHubWidget";

const WIDGETS: Record<WidgetType, (props: { widget: WidgetConfig }) => React.ReactNode> = {
  "procurement-hub": ProcurementHubWidget,
};

/** The widgets from config.json, for signed-in users only: they read the user's own data. */
export function Widgets() {
  const { t } = useTranslation();
  const { widgets } = useRuntimeConfig();
  const auth = useAuth();
  if (!auth.user || widgets.length === 0) return null;

  return (
    <Stack gap="3">
      <TitleBar level={2} title={t("widgets.title")} />
      <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} gap="4">
        {widgets.map((widget) => {
          const Widget = WIDGETS[widget.type];
          return <Widget key={`${widget.type}:${widget.api}`} widget={widget} />;
        })}
      </SimpleGrid>
    </Stack>
  );
}
