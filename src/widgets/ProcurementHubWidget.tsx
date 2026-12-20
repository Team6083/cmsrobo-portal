import { Badge, Button, HStack, Link, SkeletonText, Stack, Text } from "@chakra-ui/react";
import { isMissingRole } from "@team6083/ui";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import { LuShoppingCart } from "react-icons/lu";

import { useApiBaseUrl, type WidgetConfig } from "../config";
import { useTokenSource } from "../integrations/api";
import { appLink, fetchTaskRows } from "../integrations/procurement-hub";
import { WidgetCard } from "./WidgetCard";

/** What waits for the user in procurement-hub, as counts that link to where it is done. */
export function ProcurementHubWidget({ widget }: { widget: WidgetConfig }) {
  const { t } = useTranslation();
  const baseUrl = useApiBaseUrl(widget.api);
  const tokens = useTokenSource();
  const sub = useAuth().user?.profile.sub;

  const tasks = useQuery({
    // Scoped by API and user, so another account never sees these counts.
    queryKey: ["procurement-hub", widget.api, "me/tasks", sub],
    queryFn: ({ signal }) => fetchTaskRows(baseUrl, tokens, signal),
    enabled: !!sub,
  });

  let body;
  if (tasks.isPending) {
    body = <SkeletonText noOfLines={3} />;
  } else if (tasks.isError) {
    body = (
      <Stack gap="2" align="flex-start">
        <Text color="fg.muted" textStyle="sm">
          {isMissingRole(tasks.error)
            ? t("widgets.noAccess")
            : t("widgets.unavailable")}
        </Text>
        {!isMissingRole(tasks.error) && (
          <Button size="xs" variant="outline" onClick={() => void tasks.refetch()}>
            {t("widgets.retry")}
          </Button>
        )}
      </Stack>
    );
  } else if (tasks.data.length === 0) {
    body = (
      <Text color="fg.muted" textStyle="sm">
        {t("widgets.procurementHub.empty")}
      </Text>
    );
  } else {
    body = (
      <Stack as="ul" gap="1.5" listStyle="none">
        {tasks.data.map((row) => (
          <HStack as="li" key={row.kind} justify="space-between" gap="3">
            <Link href={appLink(widget.url, row.path)} target="_blank" rel="noreferrer" textStyle="sm">
              {t(`widgets.procurementHub.${row.kind}`)}
            </Link>
            <Badge colorPalette="orange" fontVariantNumeric="tabular-nums">
              {row.count}
            </Badge>
          </HStack>
        ))}
      </Stack>
    );
  }

  return (
    <WidgetCard icon={<LuShoppingCart />} title={t("widgets.procurementHub.title")} url={widget.url}>
      {body}
    </WidgetCard>
  );
}
