// Finding what the portal itself holds by what is typed in the search.

import type { LocalizedText } from "../content-schema";

/** Ignores case and full-width forms, which Chinese input methods type. */
const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

const allLanguages = (text: LocalizedText | undefined): string[] => {
  if (text === undefined) return [];
  return typeof text === "string" ? [text] : Object.values(text);
};

/**
 * Whether every word typed is in one of the texts, in any language: people
 * know a service by either name. Nothing typed matches everything.
 */
export function matches(typed: string, texts: (LocalizedText | undefined)[]): boolean {
  const words = normalize(typed).split(/\s+/).filter(Boolean);
  const text = normalize(texts.flatMap(allLanguages).join("\n"));
  return words.every((word) => text.includes(word));
}
