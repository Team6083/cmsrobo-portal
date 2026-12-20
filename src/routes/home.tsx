import { Badge, Card, Icon, LinkBox, LinkOverlay, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { EmptyState, TitleBar } from "@team6083/ui";
import { useTranslation } from "react-i18next";
import { LuExternalLink, LuLayoutGrid } from "react-icons/lu";

import { useRuntimeConfig } from "../config";
import { localize, SERVICE_ICON } from "../services";

export default function Home() {
  const { t, i18n } = useTranslation();
  const { orgName, services } = useRuntimeConfig();
  const text = (value: Parameters<typeof localize>[0]) => localize(value, i18n.language);

  return (
    <Stack gap="6">
      <title>{[t("app.name"), orgName].filter(Boolean).join(" · ")}</title>
      <TitleBar level={1} title={t("home.title")} description={t("home.description")} />
      {services.length === 0 ? (
        <EmptyState
          icon={<LuLayoutGrid />}
          title={t("home.emptyTitle")}
          description={t("home.emptyDescription")}
        />
      ) : (
        <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} gap="4">
          {services.map((service) => {
            const name = text(service.name);
            return (
              <LinkBox as="article" key={service.url}>
                <Card.Root
                  size="sm"
                  h="full"
                  transition="border-color 0.15s"
                  _hover={{ borderColor: "colorPalette.solid" }}
                  colorPalette="brand"
                >
                  <Card.Body gap="2">
                    <Stack direction="row" align="center" gap="3">
                      <Icon size="lg" color="colorPalette.fg" aria-hidden>
                        {SERVICE_ICON[service.icon ?? "link"]}
                      </Icon>
                      <Card.Title flex="1">
                        <LinkOverlay
                          href={service.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={t("home.open", { name })}
                        >
                          {name}
                        </LinkOverlay>
                      </Card.Title>
                      {service.beta && <Badge colorPalette="orange">{t("home.beta")}</Badge>}
                      <Icon size="sm" color="fg.subtle" aria-hidden>
                        <LuExternalLink />
                      </Icon>
                    </Stack>
                    {service.description && (
                      <Card.Description>{text(service.description)}</Card.Description>
                    )}
                    {service.note && (
                      <Text textStyle="xs" color="fg.muted">
                        {text(service.note)}
                      </Text>
                    )}
                  </Card.Body>
                </Card.Root>
              </LinkBox>
            );
          })}
        </SimpleGrid>
      )}
    </Stack>
  );
}
