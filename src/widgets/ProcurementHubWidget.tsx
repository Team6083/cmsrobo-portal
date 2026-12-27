import { Badge, Button, HStack, Link, Stack, Text } from "@chakra-ui/react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LuShoppingCart } from "react-icons/lu";

import type { WidgetConfig } from "../config";
import { appLink } from "../integrations/api";
import type { TaskRow } from "../integrations/procurement-hub";
import { WidgetCard } from "./WidgetCard";

/**
 * What waits for the user in procurement-hub, as counts that link to where in
 * SupplyHub it is done. Widgets shows it only with work waiting or after an error.
 */
export function ProcurementHubWidget({
  widget,
  query,
}: {
  widget: WidgetConfig;
  query: UseQueryResult<TaskRow[]>;
}) {
  const { t } = useTranslation();

  return (
    <WidgetCard icon={<LuShoppingCart />} title={t("widgets.procurementHub.title")} url={widget.url}>
      {query.isError ? (
        <Stack gap="2" align="flex-start">
          <Text color="fg.muted" textStyle="sm">
            {t("widgets.unavailable")}
          </Text>
          <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
            {t("widgets.retry")}
          </Button>
        </Stack>
      ) : (
        <Stack as="ul" gap="1.5" listStyle="none">
          {(query.data ?? []).map((row) => (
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
      )}
    </WidgetCard>
  );
}
