import { Badge, Button, HStack, Link, Stack, Text } from "@chakra-ui/react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { WidgetConfig } from "../config";
import { appLink } from "../integrations/api";
import type { WidgetRow } from "./types";
import { WidgetCard } from "./WidgetCard";

/**
 * What waits for the user in one system, as counts that link to where in its
 * web app it is done. Widgets shows it only with work waiting or after an error.
 */
export function TaskWidget({
  widget,
  icon,
  texts,
  query,
}: {
  widget: WidgetConfig;
  icon: ReactNode;
  /** Where its title and the labels of its rows are in the locales. */
  texts: string;
  query: UseQueryResult<WidgetRow[]>;
}) {
  const { t } = useTranslation();

  return (
    <WidgetCard icon={icon} title={t(`${texts}.title`)} url={widget.url}>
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
            <HStack as="li" key={row.kind} gap="2">
              <Link href={appLink(widget.url, row.path)} target="_blank" rel="noreferrer" textStyle="sm" me="auto">
                {t(`${texts}.${row.kind}`)}
              </Link>
              {!!row.overdue && (
                <Badge colorPalette="red" flexShrink="0" fontVariantNumeric="tabular-nums">
                  {t("widgets.overdue", { count: row.overdue })}
                </Badge>
              )}
              <Badge colorPalette="orange" flexShrink="0" fontVariantNumeric="tabular-nums">
                {row.more ? `${row.count}+` : row.count}
              </Badge>
            </HStack>
          ))}
        </Stack>
      )}
    </WidgetCard>
  );
}
