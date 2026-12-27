import { useEffect, useRef } from "react";
import { Input, InputGroup, Kbd } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { LuSearch } from "react-icons/lu";

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select"))
  );
}

/** "/" outside a text field, or Ctrl+K / ⌘K anywhere. */
function isSearchShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.altKey) return false;
  if (event.ctrlKey || event.metaKey) return !event.shiftKey && event.key.toLowerCase() === "k";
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
        // Gives way to the browser's clear button once there is text.
        endElement={value ? undefined : <Kbd aria-hidden hideBelow="md">/</Kbd>}
      >
        <Input
          ref={input}
          type="search"
          enterKeyHint="go"
          autoComplete="off"
          aria-label={t("home.search")}
          aria-keyshortcuts="/ Control+K Meta+K"
          placeholder={t("home.search")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // While composing, Escape belongs to the input method.
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (value) onChange("");
            else event.currentTarget.blur();
          }}
        />
      </InputGroup>
    </form>
  );
}
