import { useEffect, useRef, useState } from "react";
import { CloseButton, Input, InputGroup, Kbd } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LuSearch } from "react-icons/lu";

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Whether the key goes to an input method. Safari ends the composition before
 * the keydown that ended it, which then only has the keyCode to tell.
 */
const isForInputMethod = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select"))
  );
}

/** An open menu or modal dialog keeps the focus, so the shortcut can't have it. */
const isFocusHeld = () =>
  document.querySelector('[role="menu"][data-state="open"], [aria-modal="true"][data-state="open"]') !== null;

/**
 * "/" outside a text field, or Ctrl+K, which is ⌘K on a Mac: there, Ctrl+K
 * deletes to the end of the line.
 */
function isSearchShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || isForInputMethod(event) || event.altKey || isFocusHeld()) return false;
  if (event.ctrlKey || event.metaKey) {
    const [modifier, other] = isMac() ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
    return modifier && !other && !event.shiftKey && event.key.toLowerCase() === "k";
  }
  // Shift is allowed: some keyboard layouts need it to type "/".
  return event.key === "/" && !isTyping(event.target);
}

/** The home page's search box. Enter calls onSubmit; Escape clears it, then leaves it. */
export function ServiceSearch({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  // What the box shows while an input method composes. Searching for half a
  // character, such as ㄈㄥ on the way to 封, would find nothing.
  const [composing, setComposing] = useState<string>();

  const search = (typed: string) => {
    setComposing(undefined);
    onChange(typed);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return;
      // Keeps "/" out of the box, and the browser's own shortcut from running.
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const shown = composing ?? value;
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <InputGroup
        maxW={{ md: "md" }}
        startElement={<LuSearch aria-hidden />}
        endElement={
          shown ? (
            <CloseButton
              size="xs"
              me="-2"
              aria-label={t("home.clearSearch")}
              onClick={() => {
                search("");
                input.current?.focus();
              }}
            />
          ) : (
            <Kbd aria-hidden hideBelow="md">/</Kbd>
          )
        }
      >
        <Input
          ref={input}
          type="search"
          enterKeyHint="go"
          autoComplete="off"
          // Below 16px, iOS zooms the page in when the box gets the focus.
          fontSize={{ base: "md", md: "sm" }}
          aria-label={t("home.search")}
          aria-keyshortcuts={isMac() ? "/ Meta+K" : "/ Control+K"}
          placeholder={t("home.search")}
          value={shown}
          onChange={(event) => {
            const typed = event.target.value;
            if ((event.nativeEvent as InputEvent).isComposing) setComposing(typed);
            else search(typed);
          }}
          // Chromium's last input event comes before this and still says composing.
          onCompositionEnd={(event) => search(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || isForInputMethod(event.nativeEvent)) return;
            event.preventDefault();
            if (value) search("");
            else event.currentTarget.blur();
          }}
        />
      </InputGroup>
    </form>
  );
}
