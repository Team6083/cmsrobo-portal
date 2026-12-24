// Finding a Lucide icon by its name, or by what it is about ("robot" finds
// bot) once lucide-static's tags have loaded.

import { LUCIDE_NAMES } from "../lucide-names";

export type IconTags = Readonly<Record<string, readonly string[]>>;

/** Offered before anything is typed. */
const SUGGESTED = [
  "link", "archive", "book-open", "bot", "calendar", "chart-line", "clock", "folder-git-2", "key-round", "mail",
  "messages-square", "package", "printer", "scan-barcode", "shopping-cart", "tag", "users", "wrench",
];

/** The name someone meant: "Shopping Cart" is shopping-cart. */
export const iconNameFrom = (typed: string) => typed.trim().toLowerCase().replace(/[\s_]+/g, "-");

/** Best first: the name itself, names starting with it, with a word starting with it, containing it, then tags. */
export function searchIcons(typed: string, tags: IconTags = {}, limit = 40): string[] {
  const query = iconNameFrom(typed);
  if (!query) return SUGGESTED;
  const rank = (name: string): number => {
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(`-${query}`)) return 2;
    const own = tags[name] ?? [];
    if (own.includes(query)) return 3;
    if (name.includes(query)) return 4;
    return own.some((tag) => tag.startsWith(query)) ? 5 : -1;
  };
  return LUCIDE_NAMES.map((name) => ({ name, rank: rank(name) }))
    .filter((item) => item.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length)
    .slice(0, limit)
    .map((item) => item.name);
}
