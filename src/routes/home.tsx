import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Heading,
  HStack,
  Icon,
  Link,
  LinkBox,
  LinkOverlay,
  Separator,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  VisuallyHidden,
} from "@chakra-ui/react";
import { EmptyState, memberDisplayName, TitleBar } from "@team6083/ui";
import { useAuth } from "react-oidc-context";
import { useTranslation } from "react-i18next";
import { LuCalendar, LuExternalLink, LuLayoutGrid, LuMegaphone, LuSearchX } from "react-icons/lu";

import { useRuntimeConfig } from "../config";
import type { PublicCategory, PublicNews, PublicService } from "../content-schema";
import { useHomeContent } from "../integrations/content";
import { searchServices } from "../service-search";
import { DEFAULT_ICON, localize, LucideIcon } from "../services";
import { ServiceSearch } from "../ServiceSearch";
import { Widgets } from "../widgets/Widgets";

/** The newest notice by date; ties go to the one listed first. */
export function latestNews(news: PublicNews[]): PublicNews | undefined {
  return news.reduce<PublicNews | undefined>(
    (latest, item) => (!latest || item.date > latest.date ? item : latest),
    undefined,
  );
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
const LATIN_OR_DIGIT = /[0-9A-Za-z]/;

/**
 * The date as "Monday, December 21" or "12 月 21 日 星期一": Intl runs Chinese
 * into the digits ("12月21日星期一"), so put a space where a part meets
 * Chinese, as Chinese copywriting guidelines ask.
 */
export function formatToday(date: Date, locale: string): string {
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).formatToParts(date);
  return parts.reduce((text, { value }) => {
    const before = text.at(-1);
    const after = value[0];
    const spaced =
      before !== undefined &&
      after !== undefined &&
      (CJK.test(before) || CJK.test(after)) &&
      (CJK.test(before) || LATIN_OR_DIGIT.test(before)) &&
      (CJK.test(after) || LATIN_OR_DIGIT.test(after));
    return spaced ? `${text} ${value}` : text + value;
  }, "");
}

/** Like a phone's "at a glance": a greeting, today's date and the newest notice. */
function AtAGlance() {
  const { t, i18n } = useTranslation();
  const { orgName } = useRuntimeConfig();
  const news = useHomeContent("news").data?.items ?? [];
  const profile = useAuth().user?.profile;
  const name = profile ? memberDisplayName(profile) || profile.preferred_username : undefined;
  let greeting = t("home.welcomeNoOrg");
  if (name) greeting = t("home.greeting", { name });
  else if (orgName) greeting = t("home.welcome", { orgName });

  const today = formatToday(new Date(), i18n.language);
  const latest = latestNews(news);
  const latestText = latest && localize(latest.text, i18n.language);

  return (
    <Stack as="section" aria-label={t("home.atAGlance")} gap="2">
      <Heading as="h1" size={{ base: "3xl", md: "4xl" }} fontWeight="normal">
        {greeting}
      </Heading>
      <HStack gap="4" wrap="wrap" color="fg.muted" textStyle="md">
        <HStack gap="1.5">
          <Icon aria-hidden>
            <LuCalendar />
          </Icon>
          <Text>{today}</Text>
        </HStack>
        {latest && (
          <HStack gap="1.5" minW="0">
            <Icon aria-hidden color="colorPalette.fg" colorPalette="brand">
              <LuMegaphone />
            </Icon>
            {latest.url ? (
              <Link href={latest.url} target="_blank" rel="noreferrer" color="fg" truncate>
                {latestText}
              </Link>
            ) : (
              <Text color="fg" truncate>
                {latestText}
              </Text>
            )}
          </HStack>
        )}
      </HStack>
    </Stack>
  );
}

export type ServiceGroup = { category?: PublicCategory; services: PublicService[] };

/**
 * Services under their categories, in the categories' order, leaving out empty
 * ones; those without a category come last. With no category in use, one
 * group without a heading.
 */
export function groupServices(
  services: PublicService[],
  categories: PublicCategory[],
): ServiceGroup[] {
  const groups: ServiceGroup[] = categories
    .map((category) => ({
      category,
      services: services.filter((service) => service.category === category.id),
    }))
    .filter((group) => group.services.length > 0);
  const rest = services.filter(
    (service) => !categories.some((category) => category.id === service.category),
  );
  if (rest.length > 0) groups.push({ services: rest });
  return groups;
}

/** Placeholder cards while the services load for the first time. */
function ServicesLoading() {
  const { t } = useTranslation();
  return (
    <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} gap="4" aria-busy="true" aria-label={t("home.loading")}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} h="24" rounded="l2" />
      ))}
    </SimpleGrid>
  );
}

export default function Home() {
  const { t, i18n } = useTranslation();
  const content = useHomeContent("services");
  const services = content.data?.services ?? [];
  const groups = groupServices(services, content.data?.categories ?? []);
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const shown = searchServices(groups, query);
  const count = shown.reduce((sum, group) => sum + group.services.length, 0);
  const openFirst = () => {
    const first = shown[0]?.services[0];
    if (searching && first) window.open(first.url, "_blank", "noreferrer");
  };
  const text = (value: Parameters<typeof localize>[0]) => localize(value, i18n.language);

  let list: React.ReactNode;
  if (content.isPending) list = <ServicesLoading />;
  else if (content.isError) {
    list = (
      <Alert.Root status="error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("home.loadFailed")}</Alert.Title>
        </Alert.Content>
        <Button size="sm" variant="outline" onClick={() => void content.refetch()}>
          {t("home.retry")}
        </Button>
      </Alert.Root>
    );
  }

  return (<>
    <AtAGlance />

    <Separator my="4" />

    <Stack gap="6">
      <Widgets />
      <TitleBar level={2} title={t("home.title")} description={t("home.description")} />
      {content.stale && (
        <Text textStyle="sm" color="fg.muted" role="status">
          {t("home.stale")}
        </Text>
      )}
      {services.length > 0 && (
        <>
          <ServiceSearch value={query} onChange={setQuery} onSubmit={openFirst} />
          <VisuallyHidden role="status">
            {searching && t("home.searchResults", { count })}
          </VisuallyHidden>
        </>
      )}
      {list ?? (services.length === 0 ? (
        <EmptyState
          icon={<LuLayoutGrid />}
          title={t("home.emptyTitle")}
          description={t("home.emptyDescription")}
        />
      ) : count === 0 ? (
        <EmptyState
          icon={<LuSearchX />}
          title={t("home.noMatchTitle")}
          description={t("home.noMatchDescription")}
        />
      ) : (
        shown.map((group) => (
          <Stack as="section" key={group.category?.id ?? ""} gap="3">
            {groups.length > 1 && (
              <TitleBar
                level={3}
                title={group.category ? text(group.category.name) : t("home.otherCategory")}
              />
            )}
            <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} gap="4">
              {group.services.map((service, i) => {
                const name = text(service.name);
                return (
                  <LinkBox as="article" key={`${i}:${service.url}`}>
                    <Card.Root
                      size="sm"
                      h="full"
                      transition="border-color 0.15s"
                      _hover={{ borderColor: "colorPalette.solid" }}
                      colorPalette="brand"
                    >
                      <Card.Body gap="2">
                        <Stack direction="row" align="center" gap="3">
                          <LucideIcon name={service.icon ?? DEFAULT_ICON} boxSize="6" color="colorPalette.fg" />
                          <Card.Title as={groups.length > 1 ? "h4" : "h3"} flex="1">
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
          </Stack>
        ))
      ))}
    </Stack>
  </>);
}
