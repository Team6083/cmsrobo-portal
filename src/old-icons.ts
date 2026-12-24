// The portal's own icon names, from before it took Lucide's, and the Lucide
// icon each one showed. Some are also Lucide names, of another picture (book,
// folder), so whether a name is old has to be known from where it comes from.

const OLD_ICONS: Readonly<Record<string, string>> = {
  archive: "archive",
  book: "book-open",
  chart: "chart-line",
  clock: "clock",
  folder: "folder-git-2",
  key: "key-round",
  link: "link",
  mail: "mail",
  message: "messages-square",
  printer: "printer",
  scan: "scan-barcode",
  tag: "tag",
};

/** The Lucide name of an old name; any other name as it is. */
export const lucideFromOld = (icon: string): string => (Object.hasOwn(OLD_ICONS, icon) ? OLD_ICONS[icon] : icon);

const OLD_BY_LUCIDE = new Map(Object.entries(OLD_ICONS).map(([old, lucide]) => [lucide, old]));

/** The old name for a Lucide icon, if it had one. */
export const oldFromLucide = (icon: string): string | undefined => OLD_BY_LUCIDE.get(icon);
