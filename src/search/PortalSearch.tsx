import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Dialog, IconButton, Kbd, Portal, Text } from "@chakra-ui/react";
import { Tooltip } from "@team6083/ui";
import { useTranslation } from "react-i18next";
import { LuSearch } from "react-icons/lu";

import { isFocusHeld, isMac, isSearchShortcut } from "./keys";
import { SearchPanel } from "./SearchPanel";

const OpenSearch = createContext<() => void>(() => {});

/**
 * The portal's search, over any page like Launchpad: "/" or Ctrl+K (⌘K) opens
 * it, and so do the buttons below, which must be inside this.
 */
export function PortalSearch({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return;
      if (open) {
        // Not the browser's own Ctrl+K; start over instead.
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      } else if (!isFocusHeld()) {
        // Keeps "/" out of the box as well.
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <OpenSearch.Provider value={() => setOpen(true)}>
      {children}
      <Dialog.Root
        open={open}
        onOpenChange={(details) => setOpen(details.open)}
        size="full"
        scrollBehavior="inside"
        // Growing into place would leave the edges uncovered for a moment, and a click there lost.
        motionPreset="none"
        initialFocusEl={() => input.current}
        // SearchPanel closes on Escape itself, except when it cancels an input method.
        closeOnEscape={false}
        aria-label={t("search.label")}
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Dialog.Positioner>
            {/* A set height, not size="full"'s minimum: the panel fills it, and scrolls inside it. */}
            <Dialog.Content h="100dvh" maxH="100dvh" bg="bg/85" backdropFilter="blur(24px)" boxShadow="none">
              <SearchPanel inputRef={input} onClose={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </OpenSearch.Provider>
  );
}

const shortcuts = () => (isMac() ? "/ Meta+K" : "/ Control+K");

/** Opens the search from the header. */
export function SearchButton() {
  const { t } = useTranslation();
  const openSearch = useContext(OpenSearch);
  return (
    <Tooltip content={t("search.label")}>
      <IconButton
        variant="ghost"
        size="sm"
        aria-label={t("search.label")}
        aria-keyshortcuts={shortcuts()}
        onClick={openSearch}
      >
        <LuSearch />
      </IconButton>
    </Tooltip>
  );
}

/** Opens the search from the home page, where it looks like the box it opens. */
export function SearchBoxButton() {
  const { t } = useTranslation();
  const openSearch = useContext(OpenSearch);
  return (
    <Button
      variant="outline"
      // As wide as one of the home page's three columns of services, so it lines up with the last.
      w={{ base: "full", md: "xs" }}
      flexShrink="0"
      justifyContent="flex-start"
      fontWeight="normal"
      color="fg.muted"
      aria-keyshortcuts={shortcuts()}
      onClick={openSearch}
    >
      <LuSearch aria-hidden />
      <Text as="span" flex="1" textAlign="start" truncate>
        {t("search.label")}
      </Text>
      <Kbd aria-hidden hideBelow="md" size="sm">
        /
      </Kbd>
    </Button>
  );
}
