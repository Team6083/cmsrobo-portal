import { chakra, type HTMLChakraProps } from "@chakra-ui/react";
import { version } from "lucide-static/package.json";

import type { LocalizedText } from "./content-schema";

/** The icon of a service that names none. */
export const DEFAULT_ICON = "link";

/**
 * A Lucide icon by name, in the text's color. Its SVG is a file of its own
 * (scripts/lucide-icons.ts), used as a mask, so only the icons shown are
 * loaded. Decorative: say what it means in text beside it.
 */
export function LucideIcon({ name, ...props }: { name: string } & HTMLChakraProps<"span">) {
  const mask = `url("${import.meta.env.BASE_URL}assets/lucide-${version}/${name}.svg") center / contain no-repeat`;
  return (
    <chakra.span
      aria-hidden
      data-icon={name}
      display="inline-block"
      flexShrink="0"
      boxSize="4"
      bg="currentColor"
      // High contrast would paint the background, which is the icon, like the page's.
      css={{ "@media (forced-colors: active)": { forcedColorAdjust: "none", bg: "CanvasText" } }}
      {...props}
      style={{ mask }}
    />
  );
}

/** Content text in the current language, else English, else whatever is there. */
export function localize(text: LocalizedText, language: string): string {
  if (typeof text === "string") return text;
  return text[language] ?? text.en ?? Object.values(text)[0] ?? "";
}
