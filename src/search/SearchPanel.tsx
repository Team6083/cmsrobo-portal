import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import {
  Badge,
  Box,
  Center,
  chakra,
  CloseButton,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  SimpleGrid,
  Spinner,
  Stack,
  Text,
  VisuallyHidden,
} from "@chakra-ui/react";
import { EmptyState } from "@team6083/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import { LuExternalLink, LuLayoutGrid, LuSearch, LuSearchX } from "react-icons/lu";
import { Link as RouterLink } from "react-router";

import { useUsername } from "../auth";
import { useRuntimeConfig } from "../config";
import { useHomeContent, useMe } from "../integrations/content";
import { groupServices } from "../service-groups";
import { serviceHref } from "../service-url";
import { DEFAULT_ICON, localize, LucideIcon } from "../services";
import { isForInputMethod } from "./keys";
import { matches } from "./match";
import { useSystemSearch } from "./use-system-search";

/** Scrollback takes at most 100 characters, the least of the systems searched. */
const MAX_LENGTH = 100;

type Item = {
  key: string;
  title: string;
  detail?: string;
  icon: string;
  href: string;
  /** A page of the portal, opened in place; anything else opens in a new tab. */
  internal?: boolean;
  beta?: boolean;
};

type Section = { key: string; title: string; items: Item[]; moreHref?: string; failed?: boolean };

/** What the portal itself holds: its pages, the services and the linked news. */
function usePortalSections(query: string): { services: Item[]; sections: Section[]; loading: boolean; failed: boolean } {
  const { t, i18n } = useTranslation();
  const text = (value: Parameters<typeof localize>[0]) => localize(value, i18n.language);
  const me = useMe().data;
  const content = useHomeContent("services");
  const username = useUsername();
  const news = useHomeContent("news").data?.items ?? [];

  const pages = [
    { href: "/", label: "app.home", icon: "house", allowed: true },
    { href: "/admin", label: "nav.admin", icon: "settings", allowed: me?.isAdmin },
    { href: "/news", label: "nav.news", icon: "megaphone", allowed: me?.canEditNews },
  ] as const;

  const services = groupServices(content.data?.services ?? [], content.data?.categories ?? []).flatMap((group) =>
    group.services
      .filter((service) => matches(query, [service.name, service.description, service.note, group.category?.name]))
      .map((service, i) => ({
        key: `service:${group.category?.id ?? ""}:${i}:${service.url}`,
        title: text(service.name),
        detail: service.description && text(service.description),
        icon: service.icon ?? DEFAULT_ICON,
        href: serviceHref(service.url, username),
        beta: service.beta,
      })),
  );

  const sections: Section[] = [
    { key: "services", title: t("search.services"), items: services },
    {
      key: "pages",
      title: t("search.pages"),
      items: pages
        .filter((page) => page.allowed && matches(query, [t(page.label)]))
        .map((page) => ({
          key: `page:${page.href}`,
          title: t(page.label),
          icon: page.icon,
          href: page.href,
          internal: true,
        })),
    },
    {
      key: "news",
      title: t("search.news"),
      items: news.flatMap((item) =>
        item.url && matches(query, [item.text])
          ? [{ key: `news:${item.id}`, title: text(item.text), detail: item.date, icon: "megaphone", href: item.url }]
          : [],
      ),
    },
  ];
  return {
    services,
    sections: sections.filter((section) => section.items.length > 0),
    loading: content.isPending,
    failed: content.isError,
  };
}

/** How many options are in the first row, as laid out now: one in a list, more in the grid. */
function columnsIn(listbox: HTMLElement | null): number {
  const options = [...(listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  const top = options[0]?.getBoundingClientRect().top;
  return Math.max(1, options.filter((option) => option.getBoundingClientRect().top === top).length);
}

/**
 * The search itself: every service as an icon until something is typed, then
 * what matches in the portal and, for signed-in users, in the other systems.
 * The focus stays in the box; the arrows move the highlight and Enter opens it.
 */
export function SearchPanel({
  inputRef,
  onClose,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const signedIn = !!useAuth().user;
  const hasSources = useRuntimeConfig().search.length > 0;
  const id = useId();
  const listbox = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  // What the box shows while an input method composes. Searching for half a
  // character, such as ㄈㄥ on the way to 封, would find nothing.
  const [composing, setComposing] = useState<string>();
  const [activeKey, setActiveKey] = useState<string>();

  const typing = query.trim() !== "";
  const portal = usePortalSections(query);
  const systems = useSystemSearch(query);

  const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  const sections: Section[] = [
    ...portal.sections,
    ...systems.sections.map(({ key, source, kind, page, failed }) => ({
      key,
      title: [t(`search.kinds.${kind.label}`), source.name].filter(Boolean).join(" · "),
      items: (page?.hits ?? []).map((hit) => ({
        key: `${key}:${hit.id}`,
        title: hit.title,
        detail: hit.at ? dateFormat.format(hit.at) : hit.detail,
        icon: kind.icon,
        href: hit.href,
      })),
      moreHref: page?.moreHref,
      failed,
    })),
  ];

  const items = typing ? sections.flatMap((section) => section.items) : portal.services;
  const found = items.findIndex((item) => item.key === activeKey);
  // Enter opens the first match, unless the arrows or the mouse chose another.
  const active = found >= 0 ? found : typing && items.length > 0 ? 0 : -1;
  const optionId = (index: number) => `${id}-option-${index}`;

  const search = (typed: string) => {
    setComposing(undefined);
    setQuery(typed);
    setActiveKey(undefined);
  };

  const activeId = active >= 0 ? `${id}-option-${active}` : undefined;
  const movedByKey = useRef(false);
  useEffect(() => {
    if (!movedByKey.current || !activeId) return;
    movedByKey.current = false;
    document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  const move = (step: number) => {
    if (items.length === 0) return;
    const next = active < 0 ? 0 : Math.min(items.length - 1, Math.max(0, active + step));
    movedByKey.current = true;
    setActiveKey(items[next].key);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isForInputMethod(event.nativeEvent)) return;
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const step = typing ? 1 : columnsIn(listbox.current);
      move(key === "ArrowDown" ? step : -step);
    } else if (!typing && (key === "ArrowRight" || key === "ArrowLeft")) {
      event.preventDefault();
      move(key === "ArrowRight" ? 1 : -1);
    } else if (key === "Enter") {
      event.preventDefault();
      // A click, so the link behaves as it does for the mouse.
      if (activeId) document.getElementById(activeId)?.click();
    }
  };

  const optionProps = (item: Item, index: number) => ({
    item,
    id: optionId(index),
    active: index === active,
    onPoint: () => setActiveKey(item.key),
    onOpen: onClose,
  });

  const count = items.length;
  const failed = systems.sections.some((section) => section.failed);
  let body: ReactNode;
  if (portal.loading && !typing) {
    body = (
      <Center py="10">
        <Spinner color="fg.muted" />
      </Center>
    );
  } else if (!typing && portal.failed) {
    body = <EmptyState icon={<LuSearchX />} title={t("home.loadFailed")} />;
  } else if (!typing && count === 0) {
    body = <EmptyState icon={<LuLayoutGrid />} title={t("home.emptyTitle")} />;
  } else if (count === 0 && !systems.searching && !failed) {
    body = <EmptyState icon={<LuSearchX />} title={t("search.noMatchTitle")} description={t("search.noMatchDescription")} />;
  }

  // Where each section's items start in the one order the arrows follow.
  let offset = 0;
  const placed = sections.map((section) => {
    const start = offset;
    offset += section.items.length;
    return { section, start };
  });

  return (
    <Flex
      direction="column"
      h="full"
      minH="0"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || isForInputMethod(event.nativeEvent)) return;
        event.preventDefault();
        onClose();
      }}
      // Like Launchpad, a click beside everything leaves.
      onClick={(event) => {
        if (!(event.target as Element).closest("a, button, input, [data-search-section]")) onClose();
      }}
    >
      <HStack w="full" maxW="3xl" mx="auto" px="4" pt={{ base: "4", md: "12" }} pb="4" gap="2">
        <InputGroup flex="1" startElement={<LuSearch aria-hidden />}>
          <Input
            ref={inputRef}
            size="lg"
            type="search"
            role="combobox"
            aria-expanded={count > 0}
            aria-controls={`${id}-results`}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            enterKeyHint="go"
            autoComplete="off"
            maxLength={MAX_LENGTH}
            // Below 16px, iOS zooms the page in when the box gets the focus.
            fontSize="md"
            bg="bg"
            aria-label={t("search.label")}
            placeholder={t("search.placeholder")}
            value={composing ?? query}
            onChange={(event) => {
              const typed = event.target.value;
              if ((event.nativeEvent as InputEvent).isComposing) setComposing(typed);
              else search(typed);
            }}
            // Chromium's last input event comes before this and still says composing.
            onCompositionEnd={(event) => search(event.currentTarget.value)}
            onKeyDown={onKeyDown}
          />
        </InputGroup>
        {/* In the corner where there is room, so the box is centered over the results. */}
        <CloseButton
          aria-label={t("search.close")}
          onClick={onClose}
          position={{ lg: "absolute" }}
          top={{ lg: "4" }}
          insetEnd={{ lg: "4" }}
        />
      </HStack>

      <Box flex="1" minH="0" overflowY="auto" overscrollBehavior="contain">
        <Stack w="full" maxW={typing ? "3xl" : "5xl"} mx="auto" px="4" pt="2" pb="10" gap="5">
          {body}
          <Box ref={listbox} id={`${id}-results`} role="listbox" aria-label={t("search.results")}>
            {typing ? (
              <Stack gap="5">
                {placed.map(({ section, start }) => (
                  <Box
                    key={section.key}
                    role="group"
                    aria-labelledby={`${id}-${section.key}`}
                    data-search-section
                  >
                    <Text id={`${id}-${section.key}`} textStyle="sm" fontWeight="medium" color="fg.muted" px="3" mb="1">
                      {section.title}
                    </Text>
                    {section.items.map((item, i) => (
                      <ResultRow key={item.key} {...optionProps(item, start + i)} />
                    ))}
                    {section.failed && (
                      <Text textStyle="sm" color="fg.muted" px="3" py="2">
                        {t("widgets.unavailable")}
                      </Text>
                    )}
                    {section.moreHref && (
                      <chakra.a
                        href={section.moreHref}
                        target="_blank"
                        rel="noreferrer"
                        display="inline-flex"
                        alignItems="center"
                        gap="1"
                        px="3"
                        py="1"
                        textStyle="sm"
                        color="brand.fg"
                        _hover={{ textDecoration: "underline" }}
                      >
                        {t("search.more")}
                        <LuExternalLink aria-hidden />
                      </chakra.a>
                    )}
                  </Box>
                ))}
              </Stack>
            ) : (
              <SimpleGrid templateColumns="repeat(auto-fill, minmax(7rem, 1fr))" gap={{ base: "2", md: "4" }}>
                {portal.services.map((item, i) => (
                  <ServiceTile key={item.key} {...optionProps(item, i)} />
                ))}
              </SimpleGrid>
            )}
          </Box>
          {systems.searching && (
            <HStack justify="center" color="fg.muted" textStyle="sm">
              <Spinner size="xs" />
              {t("search.searching")}
            </HStack>
          )}
          {!signedIn && hasSources && (
            <Text textAlign="center" color="fg.muted" textStyle="sm">
              {t("search.signInHint")}
            </Text>
          )}
        </Stack>
      </Box>
      <VisuallyHidden role="status">
        {typing && !systems.searching && t("search.count", { count })}
      </VisuallyHidden>
    </Flex>
  );
}

type OptionProps = { item: Item; id: string; active: boolean; onPoint: () => void; onOpen: () => void };

/** A result or service as a link; the box keeps the focus, so Tab skips it. */
function OptionLink({
  item,
  id,
  active,
  onPoint,
  onOpen,
  children,
}: OptionProps & { children: ReactNode }) {
  const props = {
    id,
    role: "option",
    "aria-selected": active,
    tabIndex: -1,
    // Not onMouseEnter: scrolling under a still mouse would move the highlight.
    onMouseMove: active ? undefined : onPoint,
    onClick: (event: React.MouseEvent) => {
      // Opening several in the background keeps the search.
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) onOpen();
    },
  };
  return item.internal ? (
    <RouterLink to={item.href} {...props}>
      {children}
    </RouterLink>
  ) : (
    <a href={item.href} target="_blank" rel="noreferrer" {...props}>
      {children}
    </a>
  );
}

function ResultRow(props: OptionProps) {
  const { t } = useTranslation();
  const { item, active } = props;
  return (
    <OptionLink {...props}>
      <HStack gap="3" px="3" py="2" rounded="l2" bg={active ? "bg.emphasized" : undefined} colorPalette="brand">
        <LucideIcon name={item.icon} boxSize="5" color="colorPalette.fg" />
        <Box flex="1" minW="0">
          <Text truncate>{item.title}</Text>
          {item.detail && (
            <Text truncate textStyle="xs" color="fg.muted">
              {item.detail}
            </Text>
          )}
        </Box>
        {item.beta && <Badge colorPalette="orange">{t("home.beta")}</Badge>}
        {!item.internal && (
          <Icon size="sm" color="fg.subtle" aria-hidden>
            <LuExternalLink />
          </Icon>
        )}
      </HStack>
    </OptionLink>
  );
}

function ServiceTile(props: OptionProps) {
  const { item, active } = props;
  return (
    <OptionLink {...props}>
      <Stack align="center" gap="2" p="3" h="full" rounded="l3" bg={active ? "bg.emphasized" : undefined}>
        <Center boxSize="16" rounded="2xl" bg="bg.panel" borderWidth="1px" shadow="sm" colorPalette="brand">
          <LucideIcon name={item.icon} boxSize="8" color="colorPalette.fg" />
        </Center>
        <Text textStyle="sm" textAlign="center" lineClamp="2">
          {item.title}
        </Text>
      </Stack>
    </OptionLink>
  );
}
