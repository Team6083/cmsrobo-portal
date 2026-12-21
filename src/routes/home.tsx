import {
  Badge,
  Card,
  Heading,
  HStack,
  Icon,
  Link,
  LinkBox,
  LinkOverlay,
  Separator,
  SimpleGrid,
  Stack,
  Text,
} from "@chakra-ui/react";
import { EmptyState, memberDisplayName, TitleBar } from "@team6083/ui";
import { useAuth } from "react-oidc-context";
import { useTranslation } from "react-i18next";
import { LuCalendar, LuExternalLink, LuLayoutGrid, LuMegaphone } from "react-icons/lu";

import {
  useRuntimeConfig,
  type CategoryConfig,
  type NewsConfig,
  type ServiceConfig,
} from "../config";
import { localize, SERVICE_ICON } from "../services";
import { Widgets } from "../widgets/Widgets";

/** The newest notice by date; ties go to the one listed first. */
export function latestNews(news: NewsConfig[]): NewsConfig | undefined {
  return news.reduce<NewsConfig | undefined>(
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
  const { orgName, news } = useRuntimeConfig();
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

export type ServiceGroup = { category?: CategoryConfig; services: ServiceConfig[] };

/**
 * Services under their categories, in the categories' order, leaving out empty
 * ones; those without a category come last. With no category in use, one
 * group without a heading.
 */
export function groupServices(
  services: ServiceConfig[],
  categories: CategoryConfig[],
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

export default function Home() {
  const { t, i18n } = useTranslation();
  const { services, categories } = useRuntimeConfig();
  const groups = groupServices(services, categories);
  const text = (value: Parameters<typeof localize>[0]) => localize(value, i18n.language);

  return (<>
    <AtAGlance />

    <Separator my="4" />

    <Stack gap="6">
      <Widgets />
      <TitleBar level={2} title={t("home.title")} description={t("home.description")} />
      {services.length === 0 ? (
        <EmptyState
          icon={<LuLayoutGrid />}
          title={t("home.emptyTitle")}
          description={t("home.emptyDescription")}
        />
      ) : (
        groups.map((group) => (
          <Stack as="section" key={group.category?.id ?? ""} gap="3">
            {groups.length > 1 && (
              <TitleBar
                level={3}
                title={group.category ? text(group.category.name) : t("home.otherCategory")}
              />
            )}
            <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} gap="4">
              {group.services.map((service) => {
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
      )}
    </Stack>
  </>);
}
