import { Card, HStack, Icon, Link } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LuExternalLink } from "react-icons/lu";

/** The frame every widget shares: an icon, a title, a link to the system, and its content. */
export function WidgetCard({
  icon,
  title,
  url,
  children,
}: {
  icon: ReactNode;
  title: string;
  url: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Card.Root as="section" size="sm" aria-label={title} colorPalette="brand">
      <Card.Header>
        <HStack gap="2">
          <Icon color="colorPalette.fg" aria-hidden>
            {icon}
          </Icon>
          <Card.Title as="h3" flex="1" textStyle="md">
            {title}
          </Card.Title>
          <Link href={url} target="_blank" rel="noreferrer" textStyle="sm" color="fg.muted">
            {t("widgets.open")}
            <LuExternalLink aria-hidden />
          </Link>
        </HStack>
      </Card.Header>
      <Card.Body>{children}</Card.Body>
    </Card.Root>
  );
}
